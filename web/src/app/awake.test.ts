import { expect, it, vi } from "vitest";
import { awake } from "./awake";

function lock() {
  return Object.assign(new EventTarget(), { released: false, release: vi.fn(async () => {}) });
}

it("requests only on opt-in and releases on hide, return and off without duplicate requests", async () => {
  const first = lock(), second = lock();
  const request = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second);
  const report = vi.fn();
  const control = awake(request, report);
  await control.visibility(true);
  expect(request).not.toHaveBeenCalled();
  await control.select(true);
  await control.visibility(false);
  expect(first.release).toHaveBeenCalledOnce();
  await control.visibility(true);
  await control.visibility(true);
  first.dispatchEvent(new Event("release"));
  expect(request).toHaveBeenCalledTimes(2);
  expect(report).toHaveBeenLastCalledWith(true, "Screen will stay awake");
  await control.select(false);
  expect(second.release).toHaveBeenCalledOnce();
});

it("releases a late grant if the viewer changed their mind", async () => {
  const grant = lock();
  const report = vi.fn();
  const control = awake(async () => grant, report);
  await Promise.all([control.select(true), control.select(false)]);
  expect(grant.release).toHaveBeenCalledOnce();
  expect(report).toHaveBeenLastCalledWith(false, "");
});

it("does not retry a refusal or system release without a fresh opt-in", async () => {
  const grant = lock();
  const request = vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValueOnce(grant);
  const report = vi.fn();
  const control = awake(request, report);
  await control.select(true);
  expect(report).toHaveBeenLastCalledWith(false, expect.stringContaining("unavailable"));
  await control.select(true);
  grant.dispatchEvent(new Event("release"));
  await control.visibility(true);
  expect(request).toHaveBeenCalledTimes(2);
  expect(report).toHaveBeenLastCalledWith(false, expect.stringContaining("unavailable"));
});

it("keeps opt-in when the browser releases before visibilitychange", async () => {
  const first = lock();
  const request = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(lock());
  const report = vi.fn();
  let hidden = false;
  const control = awake(request, report, () => hidden);
  await control.select(true);
  hidden = true;
  first.dispatchEvent(new Event("release"));
  await control.visibility(false);
  expect(report).toHaveBeenLastCalledWith(true, "Paused");
  expect(first.release).not.toHaveBeenCalled();
  hidden = false;
  await control.visibility(true);
  expect(request).toHaveBeenCalledTimes(2);
  expect(report).toHaveBeenLastCalledWith(true, "Screen will stay awake");
});

it("ignores a stale request refusal after a hide and return", async () => {
  let refuse!: () => void;
  const delayed = new Promise<never>((_, reject) => { refuse = reject; });
  const request = vi.fn().mockReturnValueOnce(delayed).mockResolvedValueOnce(lock());
  const report = vi.fn();
  const control = awake(request, report);
  const first = control.select(true);
  await control.visibility(false);
  await control.visibility(true);
  refuse();
  await first;
  expect(report).toHaveBeenLastCalledWith(true, "Screen will stay awake");
});
