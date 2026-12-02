/*
 * Face helpers shared by kiosk/index.html (face check) and kiosk/enroll.html (enrollment).
 * Uses the open-source face-api library (@vladmandic/face-api 1.7.13). The face model
 * runs on this device; photos are never uploaded. Only face "signatures"
 * (128 numbers per sample) are sent to the attendance sheet.
 */
(function () {
  'use strict';

  const LIB_URL = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.13/dist/face-api.js';
  const MODEL_URL = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.13/model';
  let loading = null;

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = resolve;
      s.onerror = function () { reject(new Error('Could not load the face library.')); };
      document.head.appendChild(s);
    });
  }

  /** Loads the library and the three models once, then warms them up so the first check is quick. */
  function load() {
    if (!loading) {
      loading = (async function () {
        if (typeof window.faceapi === 'undefined') await loadScript(LIB_URL);
        await faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL);
        await faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL);
        await faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL);
        try {
          const c = document.createElement('canvas');
          c.width = 150;
          c.height = 150;
          await faceapi.detectAllFaces(c, new faceapi.TinyFaceDetectorOptions({ inputSize: 160 }));
          await faceapi.computeFaceDescriptor(c);
        } catch (e) { /* warm-up is optional */ }
        return true;
      })().catch(function (e) { loading = null; throw e; });
    }
    return loading;
  }

  /**
   * Finds faces in a video, image or canvas.
   * @return {Promise<Array<{descriptor: Float32Array, landmarks: Array<{x:number,y:number}>, score: number,
   *          box: {x:number,y:number,width:number,height:number}}>>} largest face first
   */
  async function detect(source, inputSize) {
    const found = await faceapi
      .detectAllFaces(source, new faceapi.TinyFaceDetectorOptions({ inputSize: inputSize || 320, scoreThreshold: 0.5 }))
      .withFaceLandmarks()
      .withFaceDescriptors();
    return found
      .map(function (f) {
        return { descriptor: f.descriptor, landmarks: f.landmarks.positions, score: f.detection.score, box: f.detection.box };
      })
      .sort(function (a, b) { return b.box.width * b.box.height - a.box.width * a.box.height; });
  }

  /** Euclidean distance between two signatures: about 0.2-0.4 same person, 0.5+ different people. */
  function distance(a, b) {
    let s = 0;
    for (let i = 0; i < 128; i++) {
      const d = a[i] - b[i];
      s += d * d;
    }
    return Math.sqrt(s);
  }

  /** Smallest distance from a signature to any enrolled sample. */
  function bestDistance(descriptor, samples) {
    let best = Infinity;
    for (let i = 0; i < samples.length; i++) {
      const d = distance(descriptor, samples[i]);
      if (d < best) best = d;
    }
    return best;
  }

  /** Eye openness from 68 landmarks (eye aspect ratio): about 0.3 open, under 0.2 closed. */
  function eyeOpenness(points) {
    function ear(start) {
      const p = points.slice(start, start + 6);
      const dist = function (a, b) { return Math.hypot(a.x - b.x, a.y - b.y); };
      return (dist(p[1], p[5]) + dist(p[2], p[4])) / (2 * dist(p[0], p[3]));
    }
    return (ear(36) + ear(42)) / 2;
  }

  window.FaceKit = { load: load, detect: detect, distance: distance, bestDistance: bestDistance, eyeOpenness: eyeOpenness };
})();
