import { describe, expect, it } from "vitest";
import { authMessage } from "./authMessages";

describe("authMessage", () => {
  it("explains common Supabase errors in plain words", () => {
    expect(authMessage("Invalid login credentials")).toBe("Wrong email or password.");
    expect(authMessage("Email not confirmed")).toMatch(/confirm your email/);
    expect(authMessage("User already registered")).toMatch(/already exists/);
    expect(authMessage("Unsupported provider: provider is not enabled")).toMatch(/Google/);
    expect(authMessage("email rate limit exceeded")).toMatch(/Wait a few minutes/);
    expect(authMessage("New password should be different from the old password.")).toMatch(
      /not used before/,
    );
    expect(
      authMessage("For security purposes, you can only request this after 52 seconds."),
    ).toMatch(/wait a minute/i);
  });

  it("passes other errors through unchanged", () => {
    expect(authMessage("Network error")).toBe("Network error");
  });
});
