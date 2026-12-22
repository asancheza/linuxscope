"use strict";

const viewport = document.getElementById("preview-viewport");
const preview = document.getElementById("product-frame");
new ResizeObserver(() => {
  preview.style.transform = `scale(${viewport.clientWidth / 1440})`;
}).observe(viewport);

let feedbackTimeout;
document.getElementById("copy-install").addEventListener("click", async () => {
  const status = document.getElementById("copy-status");
  clearTimeout(feedbackTimeout);
  if (!navigator.clipboard) {
    status.textContent = "Clipboard unavailable. Select and copy the command above.";
  } else {
    try {
      await navigator.clipboard.writeText(document.getElementById("hero-command").textContent);
      status.textContent = "Installation command copied. Nothing was executed.";
    } catch (error) {
      status.textContent = `Unable to copy the command: ${error.message}`;
    }
  }
  status.hidden = false;
  feedbackTimeout = setTimeout(() => { status.hidden = true; }, 4000);
});
