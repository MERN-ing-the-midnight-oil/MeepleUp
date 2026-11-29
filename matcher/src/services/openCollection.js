import { primeCamera } from "./cameraPrime.js";
import { hasSubmittedCollection, readActiveTableId } from "./collectionGate.js";

/**
 * Step 1 is the camera. The table, and its survey QR, are created only
 * after the stack of games has been submitted.
 */
export function openGameCollection({ navigate }) {
  const existing = readActiveTableId();
  if (existing && hasSubmittedCollection()) {
    navigate(`/t/${existing}?invite=1`);
    return existing;
  }
  primeCamera();
  navigate("/scan");
  return null;
}
