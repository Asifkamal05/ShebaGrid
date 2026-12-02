import { describe, expect, it } from "vitest";
import { complaint, MIRPUR } from "./fixtures";
import { offsetMeters } from "./geo";
import {
  DUPLICATE_RADIUS_M,
  DuplicateReportError,
  detectLocalDuplicates,
  findLocationDuplicate,
  findPhotoDuplicate,
  hashPhotoDataUrl,
  isActiveStatus,
  localDuplicateInfo,
  sha256Hex,
} from "./duplicate-detection";
import type { Complaint, LatLng } from "./types";

/** A complaint carrying a photo fingerprint, at Mirpur-10 unless another spot is given. */
function withPhoto(
  hash: string,
  overrides: Partial<Complaint> & { at?: LatLng } = {},
): Complaint {
  const { at, ...rest } = overrides;
  return { ...complaint("open", { at: at ?? MIRPUR }), photoHash: hash, ...rest };
}

describe("active statuses", () => {
  it("treats open, assigned, in-progress and escalated as active", () => {
    expect(isActiveStatus("open")).toBe(true);
    expect(isActiveStatus("assigned")).toBe(true);
    expect(isActiveStatus("in-progress")).toBe(true);
    expect(isActiveStatus("escalated")).toBe(true);
  });

  it("does not treat a resolved or verified complaint as active", () => {
    expect(isActiveStatus("resolved")).toBe(false);
    expect(isActiveStatus("verified")).toBe(false);
  });
});

describe("photo duplicate detection (mechanism A)", () => {
  it("finds an active complaint with the same photo hash", () => {
    const existing = withPhoto("hash-1");
    expect(findPhotoDuplicate("hash-1", [existing])).toBe(existing);
  });

  it("ignores a different photo hash", () => {
    expect(findPhotoDuplicate("hash-2", [withPhoto("hash-1")])).toBeNull();
  });

  it("matches the same photo even at a completely different location", () => {
    const far = withPhoto("hash-1", offsetMeters(MIRPUR, 5000, 0));
    const matches = detectLocalDuplicates(
      { photoHash: "hash-1", point: MIRPUR },
      [far],
    );
    expect(matches.photo).toBe(far);
    expect(matches.location).toBeNull();
  });

  it("does not match a photo on a resolved complaint", () => {
    expect(findPhotoDuplicate("hash-1", [withPhoto("hash-1", { status: "resolved" })])).toBeNull();
  });

  it("ignores an empty hash", () => {
    expect(findPhotoDuplicate("", [withPhoto("")])).toBeNull();
    expect(findPhotoDuplicate(null, [withPhoto("hash-1")])).toBeNull();
  });
});

describe("location duplicate detection (mechanism B)", () => {
  it("flags an active complaint 10 metres away", () => {
    const existing = complaint("open", { at: MIRPUR });
    const found = findLocationDuplicate(offsetMeters(MIRPUR, 10, 0), [existing]);
    expect(found?.complaint).toBe(existing);
    expect(found?.distance).toBeCloseTo(10, 0);
  });

  it("does not flag an active complaint 25 metres away", () => {
    const existing = complaint("open", { at: MIRPUR });
    expect(findLocationDuplicate(offsetMeters(MIRPUR, 25, 0), [existing])).toBeNull();
  });

  it("uses a 20 metre threshold", () => {
    expect(DUPLICATE_RADIUS_M).toBe(20);
  });

  it("works without a photograph", () => {
    const existing = complaint("open", { at: MIRPUR });
    const matches = detectLocalDuplicates(
      { photoHash: null, point: offsetMeters(MIRPUR, 8, 0) },
      [existing],
    );
    expect(matches.photo).toBeNull();
    expect(matches.location?.complaint).toBe(existing);
  });

  it("does not flag a resolved complaint at the same spot", () => {
    const fixed = complaint("resolved", { at: MIRPUR });
    expect(findLocationDuplicate(MIRPUR, [fixed])).toBeNull();
  });

  it("picks the nearest of several active complaints", () => {
    const close = complaint("open", { id: "SG-0001", at: offsetMeters(MIRPUR, 15, 0) });
    const closer = complaint("open", { id: "SG-0002", at: offsetMeters(MIRPUR, 5, 0) });
    expect(findLocationDuplicate(MIRPUR, [close, closer])?.complaint.id).toBe("SG-0002");
  });
});

describe("different photo and different location", () => {
  it("reports no duplicate and produces no warning", () => {
    const existing = withPhoto("hash-1", offsetMeters(MIRPUR, 100, 0));
    const matches = detectLocalDuplicates(
      { photoHash: "hash-2", point: MIRPUR },
      [existing],
    );
    expect(matches.photo).toBeNull();
    expect(matches.location).toBeNull();
    expect(localDuplicateInfo(matches, () => false)).toBeNull();
  });
});

describe("the warning payload", () => {
  it("leads with the photo match and keeps the location match", () => {
    const photoMatch = withPhoto("hash-1", { id: "SG-0003", at: offsetMeters(MIRPUR, 400, 0) });
    const locationMatch = complaint("open", { id: "SG-0004", at: offsetMeters(MIRPUR, 5, 0) });
    const matches = detectLocalDuplicates(
      { photoHash: "hash-1", point: MIRPUR },
      [photoMatch, locationMatch],
    );
    const info = localDuplicateInfo(matches, () => true);
    expect(info?.primary.ticket).toBe("SG-0003");
    expect(info?.photo?.ticket).toBe("SG-0003");
    expect(info?.location?.ticket).toBe("SG-0004");
    expect(info?.location?.distance).toBeCloseTo(5, 0);
    expect(info?.photo?.reason).toBe("photo");
    expect(info?.location?.reason).toBe("location");
  });

  it("yields a single primary match when both mechanisms find the same complaint", () => {
    const both = withPhoto("hash-1", { id: "SG-0009", at: MIRPUR });
    const matches = detectLocalDuplicates({ photoHash: "hash-1", point: MIRPUR }, [both]);
    const info = localDuplicateInfo(matches, () => true);
    expect(info?.primary.ticket).toBe("SG-0009");
    expect(info?.photo?.ticket).toBe(info?.location?.ticket);
  });

  it("carries the match on the error", () => {
    const info = localDuplicateInfo(
      detectLocalDuplicates({ photoHash: null, point: MIRPUR }, [complaint("open")]),
      () => true,
    );
    expect(info).not.toBeNull();
    const error = new DuplicateReportError(info!);
    expect(error.name).toBe("DuplicateReportError");
    expect(error.info.primary.ticket).toBe("SG-0001");
  });

  it("records whether the caller may open the existing complaint", () => {
    const existing = complaint("open", { at: MIRPUR, mine: false });
    const matches = detectLocalDuplicates({ photoHash: null, point: MIRPUR }, [existing]);
    expect(localDuplicateInfo(matches, () => false)?.primary.viewable).toBe(false);
    expect(localDuplicateInfo(matches, () => true)?.primary.viewable).toBe(true);
  });
});

describe("photo hashing", () => {
  it("hashes bytes with SHA-256", async () => {
    const bytes = new TextEncoder().encode("abc");
    expect(await sha256Hex(bytes)).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("is stable for the same bytes and different for different bytes", async () => {
    const a = await sha256Hex(new Uint8Array([1, 2, 3]));
    const b = await sha256Hex(new Uint8Array([1, 2, 3]));
    const c = await sha256Hex(new Uint8Array([1, 2, 4]));
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it("hashes the bytes of a photo data URL", async () => {
    // "abc" in base64 is "YWJj".
    expect(await hashPhotoDataUrl("data:image/jpeg;base64,YWJj")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});
