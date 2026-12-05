"use strict";

const modertonVoice = (() => {
  const packPromises = new Map();
  const maxCachedPacks = 6;

  function loadPack(file) {
    const cached = packPromises.get(file);
    if (cached) {
      packPromises.delete(file);
      packPromises.set(file, cached);
      return cached;
    }

    const request = fetch("./assets/audio/voice/" + file)
      .then(response => {
        if (!response.ok) throw new Error("Voice pack HTTP " + response.status);
        return response.arrayBuffer();
      })
      .catch(error => {
        if (packPromises.get(file) === request) packPromises.delete(file);
        throw error;
      });

    packPromises.set(file, request);
    if (packPromises.size > maxCachedPacks) {
      packPromises.delete(packPromises.keys().next().value);
    }
    return request;
  }

  async function readClip(phrase) {
    if (!Object.hasOwn(modertonVoiceIndex, phrase)) return null;
    const [file, offset, length] = modertonVoiceIndex[phrase];
    if (typeof file !== 'string' || !Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) || length <= 0) throw new Error('Invalid voice index');
    const bytes = await loadPack(file);
    if (offset + length > bytes.byteLength) throw new Error("Incomplete voice pack");
    return bytes.slice(offset, offset + length);
  }

  return {readClip, count: Object.keys(modertonVoiceIndex).length};
})();
