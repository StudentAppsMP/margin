// A steady beat from a worker. Browsers slow a page's own timers down while it is in the background, but not a worker's.
setInterval(() => postMessage(0), 500);
