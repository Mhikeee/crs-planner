const status = document.querySelector('#status'), focus = document.querySelector('#focus');
chrome.runtime.sendMessage({type:'popup'}).then(data => {
  status.textContent = data?.hasPlan
    ? `${data.count} ranked wishes for ${data.term}. Sign in directly to CRS and open Preenlistment.`
    : 'Build schedules on the planner, then choose Open CRS Assistant beneath the ranked wishlist.';
  focus.hidden = !data?.hasPlan;
});
focus.addEventListener('click', async () => {
  const result = await chrome.runtime.sendMessage({type:'focus'});
  if (result?.error) status.textContent = 'That CRS tab was closed. Stage the wishlist again.';
});
