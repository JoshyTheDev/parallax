// Copy buttons for command blocks. Each button names a code element in data-copy and copies its text.
// Falls back to selecting the text where the clipboard API is unavailable. No network use.
(() => {
  const reset = (btn) => {
    setTimeout(() => {
      btn.textContent = 'Copy';
      btn.classList.remove('done');
    }, 2000);
  };

  const copyText = async (text, source) => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const range = document.createRange();
      range.selectNodeContents(source);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      const ok = document.execCommand('copy');
      selection.removeAllRanges();
      return ok;
    }
  };

  document.addEventListener('click', async (event) => {
    const btn = event.target.closest('button[data-copy]');
    if (!btn) return;
    const source = document.getElementById(btn.dataset.copy);
    if (!source) return;
    const text = source.textContent.replace(/\n+$/, '');
    const ok = await copyText(text, source);
    const live = btn.parentElement.querySelector('.gs-live');
    btn.textContent = ok ? 'Copied' : 'Select text';
    btn.classList.toggle('done', ok);
    if (live) live.textContent = ok ? 'Command copied to the clipboard.' : 'Copying failed. The text is selected for copying by hand.';
    reset(btn);
  });
})();
