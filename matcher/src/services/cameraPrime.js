/**
 * Start the camera in the same turn as the tap that asked for it.
 * Mobile browsers drop the permission prompt if getUserMedia waits
 * until after a route change.
 */

let pending = null;

const CAMERA = {
  audio: false,
  video: {
    facingMode: { ideal: "environment" },
    width: { ideal: 1920 },
    height: { ideal: 1080 },
  },
};

export function primeCamera() {
  if (pending) return pending;
  if (!navigator.mediaDevices?.getUserMedia) {
    pending = Promise.reject(new Error("Camera isn't available in this browser."));
    return pending;
  }
  pending = navigator.mediaDevices.getUserMedia(CAMERA);
  return pending;
}

/** Hand the in-flight prompt to the camera view. Later opens start their own stream. */
export function takePrimedStream() {
  const current = pending;
  pending = null;
  return current;
}
