const DB_NAME = "meeple-matcher";
const STORE = "pending";
const PHOTO_KEY = "photo";
const MAX_AGE_MS = 15 * 60 * 1000;

let claim = null;

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function runTx(mode, work) {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const outcome = { value: null };
    work(tx.objectStore(STORE), outcome);
    tx.oncomplete = () => {
      db.close();
      resolve(outcome.value);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || new Error("Could not keep the photo."));
    };
  }));
}

function asPhotoList(input) {
  return (Array.isArray(input) ? input : [input]).filter(Boolean);
}

function fileFromBlob(blob, name, type) {
  if (blob instanceof File) return blob;
  return new File([blob], name, { type: type || blob?.type || "image/jpeg" });
}

function filesFromRecord(record) {
  if (!record || Date.now() - Number(record.at || 0) >= MAX_AGE_MS) return [];
  if (Array.isArray(record.files) && record.files.length) {
    return record.files.flatMap((item, index) => {
      if (!item?.blob) return [];
      return [fileFromBlob(item.blob, item.name || `photo-${index + 1}.jpg`, item.type)];
    });
  }
  if (record.blob) return [fileFromBlob(record.blob, "photo.jpg", record.blob.type)];
  return [];
}

export function stashPendingPhoto(input) {
  const files = asPhotoList(input);
  return runTx("readwrite", (store) => {
    store.put({
      at: Date.now(),
      files: files.map((file, index) => ({
        blob: file,
        name: file.name || `photo-${index + 1}.jpg`,
        type: file.type || "image/jpeg",
      })),
    }, PHOTO_KEY);
  });
}

function readPhoto(store, outcome, { remove }) {
  const request = store.get(PHOTO_KEY);
  request.onsuccess = () => {
    const record = request.result;
    const files = filesFromRecord(record);
    if (record && (remove || !files.length)) store.delete(PHOTO_KEY);
    outcome.value = files;
  };
}

export function peekPendingPhoto() {
  return runTx("readwrite", (store, outcome) => {
    readPhoto(store, outcome, { remove: false });
  }).catch((err) => {
    console.warn("Could not read the saved photo:", err);
    return [];
  });
}

function takePhoto() {
  return runTx("readwrite", (store, outcome) => {
    readPhoto(store, outcome, { remove: true });
  }).catch((err) => {
    console.warn("Could not read the saved photo:", err);
    return [];
  });
}

/** One in-flight read so a remounting screen doesn't scan the same photo twice. */
export function claimPendingPhoto() {
  if (!claim) claim = takePhoto();
  return claim;
}

export function finishPendingPhotoClaim() {
  claim = null;
}

export function discardPendingPhoto() {
  finishPendingPhotoClaim();
  claim = runTx("readwrite", (store) => {
    store.delete(PHOTO_KEY);
  }).then(() => null).catch(() => null);
  return claim;
}
