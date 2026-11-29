import { useEffect, useRef, useState } from "react";
import { takePrimedStream } from "../services/cameraPrime.js";
import { compressImageFile } from "../utils/image.js";

function stopStream(stream) {
  stream?.getTracks?.().forEach((track) => {
    try {
      track.stop();
    } catch {
      /* ignore */
    }
  });
}

async function setTorch(track, on) {
  if (!track) return false;
  try {
    await track.applyConstraints({ advanced: [{ torch: on }] });
    return true;
  } catch {
    try {
      await track.applyConstraints({ torch: on });
      return true;
    } catch {
      return false;
    }
  }
}

function trackSupportsTorch(track) {
  if (!track?.getCapabilities) return false;
  try {
    return Boolean(track.getCapabilities()?.torch);
  } catch {
    return false;
  }
}

function releaseShots(shots) {
  shots.forEach((shot) => URL.revokeObjectURL(shot.url));
}

/**
 * Full-screen camera that collects a batch of photos.
 * The shutter stays ready after each shot. Library photos join the same filmstrip.
 * Torch uses MediaStreamTrack constraints when the device exposes them.
 */
export function CameraCapture({ open, onClose, onSubmit, disabled = false }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const trackRef = useRef(null);
  const libraryRef = useRef(null);
  const shotsRef = useRef([]);

  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [torchOn, setTorchOn] = useState(false);
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [shots, setShots] = useState([]);
  const openRef = useRef(open);
  openRef.current = open;

  useEffect(() => () => {
    releaseShots(shotsRef.current);
    shotsRef.current = [];
  }, []);

  useEffect(() => {
    if (open) return undefined;
    releaseShots(shotsRef.current);
    shotsRef.current = [];
    setShots([]);
    setAdding(false);
    return undefined;
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;

    let cancelled = false;

    const start = async () => {
      setReady(false);
      setError("");
      setTorchOn(false);
      setTorchAvailable(false);

      if (!navigator.mediaDevices?.getUserMedia) {
        setError("Camera isn’t available in this browser. Use “Choose photos” instead.");
        return;
      }

      try {
        let stream = null;
        const primed = takePrimedStream();
        if (primed) {
          try {
            stream = await primed;
          } catch {
            stream = null;
          }
        }
        if (!stream) {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: {
              facingMode: { ideal: "environment" },
              width: { ideal: 1920 },
              height: { ideal: 1080 },
            },
          });
        }
        if (cancelled) {
          stopStream(stream);
          return;
        }

        streamRef.current = stream;
        const track = stream.getVideoTracks()[0] || null;
        trackRef.current = track;
        setTorchAvailable(trackSupportsTorch(track));

        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          try {
            await video.play();
          } catch {
            /* autoplay may need a user gesture; stream is still live */
          }
        }
        setReady(true);
      } catch (err) {
        if (cancelled) return;
        const name = err?.name || "";
        if (name === "NotAllowedError" || name === "PermissionDeniedError") {
          setError("Camera permission denied. Allow access, or use “Choose photos”.");
        } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
          setError("No camera found. Use “Choose photos” instead.");
        } else {
          setError(err?.message || "Could not open the camera.");
        }
      }
    };

    start();

    return () => {
      cancelled = true;
      const track = trackRef.current;
      if (track) setTorch(track, false);
      stopStream(streamRef.current);
      streamRef.current = null;
      trackRef.current = null;
      if (videoRef.current) videoRef.current.srcObject = null;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event) => {
      if (event.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  const remember = (file) => {
    const shot = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      file,
      url: URL.createObjectURL(file),
    };
    const next = [...shotsRef.current, shot];
    shotsRef.current = next;
    setShots(next);
    return shot;
  };

  const toggleTorch = async () => {
    const track = trackRef.current;
    if (!track || !torchAvailable) return;
    const next = !torchOn;
    const ok = await setTorch(track, next);
    if (ok) setTorchOn(next);
  };

  const capture = async () => {
    if (disabled || capturing || adding || !ready) return;
    const video = videoRef.current;
    if (!video || !video.videoWidth) {
      setError("Camera isn’t ready yet.");
      return;
    }

    setCapturing(true);
    setError("");
    try {
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(video, 0, 0);

      const blob = await new Promise((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error("Could not capture photo."))),
          "image/jpeg",
          0.92,
        );
      });

      remember(new File([blob], `stack-scan-${Date.now()}.jpg`, {
        type: "image/jpeg",
        lastModified: Date.now(),
      }));
    } catch (err) {
      setError(err?.message || "Could not capture photo.");
    } finally {
      setCapturing(false);
    }
  };

  const addFromLibrary = async (list) => {
    const incoming = [...list].filter((file) => file && (!file.type || file.type.startsWith("image/")));
    if (!incoming.length) return;
    setAdding(true);
    setError("");
    try {
      for (const file of incoming) {
        if (!openRef.current) return;
        const blob = await compressImageFile(file);
        if (!openRef.current) return;
        remember(new File([blob], file.name || `photo-${Date.now()}.jpg`, {
          type: "image/jpeg",
          lastModified: Date.now(),
        }));
      }
    } catch (err) {
      setError(err?.message || "Could not add that photo.");
    } finally {
      setAdding(false);
    }
  };

  const removeShot = (id) => {
    const shot = shotsRef.current.find((item) => item.id === id);
    if (shot) URL.revokeObjectURL(shot.url);
    const next = shotsRef.current.filter((item) => item.id !== id);
    shotsRef.current = next;
    setShots(next);
  };

  const submit = () => {
    if (disabled || capturing || adding || !shots.length) return;
    onSubmit?.(shots.map((shot) => shot.file));
  };

  return (
    <div className="camera-overlay" role="dialog" aria-modal="true" aria-label="Photograph games">
      <div className="camera-overlay__stage">
        <video
          ref={videoRef}
          className="camera-overlay__video"
          playsInline
          muted
          autoPlay
        />
        {torchAvailable ? (
          <button
            type="button"
            className={`btn btn--secondary camera-overlay__torch camera-overlay__torch--float${torchOn ? " is-on" : ""}`}
            onClick={toggleTorch}
            disabled={!ready}
            aria-pressed={torchOn}
            aria-label={torchOn ? "Turn off flashlight" : "Turn on flashlight"}
          >
            <span aria-hidden="true">🔦</span>
            {torchOn ? "On" : "Torch"}
          </button>
        ) : null}
        {!ready && !error ? (
          <p className="camera-overlay__status" role="status">
            Opening camera…
          </p>
        ) : null}
        {adding ? (
          <p className="camera-overlay__status" role="status">
            Adding photos…
          </p>
        ) : null}
        {error ? (
          <p className="camera-overlay__status camera-overlay__status--error" role="alert">
            {error}
          </p>
        ) : null}
      </div>

      <div className="camera-overlay__dock">
        {shots.length ? (
          <ul className="camera-overlay__tray">
            {shots.map((shot, index) => (
              <li key={shot.id}>
                <button
                  type="button"
                  className="camera-overlay__thumb"
                  onClick={() => removeShot(shot.id)}
                  aria-label={`Remove photo ${index + 1}`}
                >
                  <img src={shot.url} alt="" />
                  <span className="camera-overlay__thumb-x" aria-hidden="true">×</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        {shots.length ? (
          <div className="camera-overlay__submit">
            <button
              type="button"
              className="btn btn--primary btn--xl"
              disabled={disabled || capturing || adding}
              onClick={submit}
            >
              {`Submit ${shots.length} photo${shots.length === 1 ? "" : "s"}`}
            </button>
          </div>
        ) : null}

        <div className="camera-overlay__bar">
          <button type="button" className="btn btn--ghost camera-overlay__side" onClick={onClose}>
            Cancel
          </button>

          <button
            type="button"
            className="camera-overlay__shutter"
            disabled={!ready || disabled || capturing || adding}
            onClick={capture}
            aria-label="Take photo"
          >
            <span className="camera-overlay__shutter-ring" />
          </button>

          <button
            type="button"
            className="btn btn--ghost camera-overlay__choose"
            disabled={disabled || adding}
            onClick={() => libraryRef.current?.click()}
          >
            Choose
          </button>
          <input
            ref={libraryRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(event) => {
              addFromLibrary(event.target.files || []);
              event.target.value = "";
            }}
          />
        </div>
      </div>
    </div>
  );
}
