// Web Worker for 2D sweeps: keeps the page responsive and reports progress.
import { sweepGrid } from './sweep2d.js';

self.onmessage = ({ data }) => {
  try {
    const grid = sweepGrid(data.scenario, data.px, data.xs, data.py, data.ys, {
      seeds: data.seeds,
      onProgress: (done, total) => self.postMessage({ progress: done / total }),
    });
    self.postMessage({ grid });
  } catch (e) {
    self.postMessage({ error: e.message });
  }
};
