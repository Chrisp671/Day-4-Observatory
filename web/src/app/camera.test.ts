/**
 * The camera is a backdrop the viewer can always turn off (DEC-074): one
 * request, only from start(), and no track left running after stop(), whatever
 * order the browser answers in.
 */
import { describe, expect, it, vi } from "vitest";
import { cameraBackdrop } from "./camera";

const source = import.meta.glob("./camera.ts", { eager: true, query: "?raw", import: "default" })["./camera.ts"] as string;

function track() {
  return Object.assign(new EventTarget(), { stop: vi.fn() });
}
function stream(tracks = [track()]) {
  return { tracks, getTracks: () => tracks, getVideoTracks: () => tracks };
}
const named = (name: string): Error => Object.assign(new Error(name), { name });

function rig(getUserMedia: unknown, extra: Record<string, unknown> = {}) {
  const attributes: Record<string, string> = {};
  const video = {
    srcObject: null as unknown, muted: false, playsInline: false,
    setAttribute: (k: string, v: string) => { attributes[k] = v; },
    play: vi.fn(async () => {}),
  };
  const win = { isSecureContext: true, navigator: { mediaDevices: { getUserMedia } }, ...extra };
  const said = vi.fn();
  const camera = cameraBackdrop(win as unknown as Window, video as unknown as HTMLVideoElement, said);
  return { camera, video, attributes, said };
}

describe("starting", () => {
  it("asks for nothing until start, then once for a silent rear camera at 720p", async () => {
    const got = stream();
    const ask = vi.fn(async (_: unknown) => got);
    const { camera, video, attributes, said } = rig(ask);
    expect(ask).not.toHaveBeenCalled();
    const first = camera.start();
    expect(ask).toHaveBeenCalledTimes(1); // inside the tap itself, before any await
    expect(camera.start()).toBe(first);
    expect(await first).toBe("on");
    expect(await camera.start()).toBe("on");
    expect(ask.mock.calls).toEqual([[{
      audio: false,
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
    }]]);
    expect(video.srcObject).toBe(got);
    expect([video.muted, video.playsInline]).toEqual([true, true]);
    expect(attributes).toEqual({ muted: "", playsinline: "" });
    expect(said.mock.calls.map((c) => c[0])).toEqual(["starting", "on"]);
  });

  it.each([
    ["NotAllowedError", "denied", "denied"],
    ["SecurityError", "denied", "denied"],
    ["NotFoundError", "unavailable", "no-camera"],
    ["OverconstrainedError", "unavailable", "no-camera"],
    ["NotReadableError", "unavailable", "busy"],
    ["AbortError", "unavailable", "busy"],
  ])("%s ends as %s", async (error, state, trouble) => {
    const { camera, said } = rig(vi.fn().mockRejectedValue(named(error)));
    expect(await camera.start()).toBe(state);
    expect(said).toHaveBeenLastCalledWith(state, trouble);
  });

  it("never throws: an insecure page, no camera API, a synchronous throw", async () => {
    const insecure = rig(vi.fn(), { isSecureContext: false });
    expect(await insecure.camera.start()).toBe("unavailable");
    expect(insecure.said).toHaveBeenLastCalledWith("unavailable", "insecure");
    const none = rig(undefined, { navigator: {} });
    expect(await none.camera.start()).toBe("unavailable");
    expect(none.said).toHaveBeenLastCalledWith("unavailable", "no-camera");
    const throws = rig(() => { throw named("NotAllowedError"); });
    expect(await throws.camera.start()).toBe("denied");
  });

  it("a video that will not play lets the camera go", async () => {
    const got = stream();
    const { camera, video } = rig(async () => got);
    video.play.mockRejectedValue(named("NotAllowedError"));
    expect(await camera.start()).toBe("unavailable");
    expect(got.tracks[0]!.stop).toHaveBeenCalledOnce();
    expect(video.srcObject).toBeNull();
  });

  it("can be asked again after a refusal", async () => {
    const { camera } = rig(vi.fn().mockRejectedValueOnce(named("NotAllowedError")).mockResolvedValueOnce(stream()));
    expect(await camera.start()).toBe("denied");
    expect(await camera.start()).toBe("on");
  });
});

describe("stopping", () => {
  it("ends every track, empties the video, and says so once", async () => {
    const got = stream([track(), track()]);
    const { camera, video, said } = rig(async () => got);
    await camera.start();
    camera.stop();
    for (const t of got.tracks) expect(t.stop).toHaveBeenCalledOnce();
    expect(video.srcObject).toBeNull();
    camera.stop();
    expect(said.mock.calls.map((c) => c[0])).toEqual(["starting", "on", "off"]);
  });

  it("wins against a grant that comes later", async () => {
    const got = stream();
    let grant!: (s: unknown) => void;
    const { camera, video, said } = rig(() => new Promise((r) => { grant = r; }));
    const started = camera.start();
    camera.stop();
    grant(got);
    expect(await started).toBe("off");
    expect(got.tracks[0]!.stop).toHaveBeenCalledOnce();
    expect(video.srcObject).toBeNull();
    expect(said).toHaveBeenLastCalledWith("off", undefined);
  });

  it("wins while the video is still starting to play", async () => {
    const got = stream();
    let play!: () => void;
    const { camera, video, said } = rig(async () => got);
    video.play.mockImplementation(() => new Promise<void>((r) => { play = r; }));
    const started = camera.start();
    await vi.waitFor(() => expect(video.play).toHaveBeenCalled());
    camera.stop();
    play();
    expect(await started).toBe("off");
    expect(said).toHaveBeenLastCalledWith("off", undefined);
  });

  it("an old grant cannot disturb a newer start", async () => {
    const old = stream(), fresh = stream();
    const grants: ((s: unknown) => void)[] = [];
    const { camera, video } = rig(() => new Promise((r) => { grants.push(r); }));
    const first = camera.start();
    camera.stop();
    const second = camera.start();
    grants[1]!(fresh);
    expect(await second).toBe("on");
    grants[0]!(old);
    expect(await first).toBe("on"); // where the camera ended up, not where this grant did
    expect(old.tracks[0]!.stop).toHaveBeenCalledOnce();
    expect(fresh.tracks[0]!.stop).not.toHaveBeenCalled();
    expect(video.srcObject).toBe(fresh);
  });

  it("a camera lost while the video is starting is reported, not called off", async () => {
    const got = stream();
    let play!: () => void;
    const { camera, video } = rig(async () => got);
    video.play.mockImplementation(() => new Promise<void>((r) => { play = r; }));
    const started = camera.start();
    await vi.waitFor(() => expect(video.play).toHaveBeenCalled());
    got.tracks[0]!.dispatchEvent(new Event("ended"));
    play();
    expect(await started).toBe("unavailable");
  });

  it("reports a camera taken away, and ignores one we already let go", async () => {
    const got = stream();
    const { camera, video, said } = rig(async () => got);
    await camera.start();
    got.tracks[0]!.dispatchEvent(new Event("ended"));
    expect(said).toHaveBeenLastCalledWith("unavailable", "ended");
    expect(video.srcObject).toBeNull();
    const count = said.mock.calls.length;
    got.tracks[0]!.dispatchEvent(new Event("ended"));
    expect(said).toHaveBeenCalledTimes(count);
  });
});

it("never reads a frame", () => {
  expect(source).not.toMatch(/drawImage|getImageData|captureStream|MediaRecorder|ImageCapture|createImageBitmap|requestVideoFrameCallback|localStorage|fetch\(/);
});
