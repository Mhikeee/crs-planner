// The page can stage data only. CRS confirmation is handled in a different isolated world.
window.addEventListener('message', async event => {
  const data = event.data;
  if (event.source !== window || event.origin !== location.origin ||
      data?.channel !== 'crs-planner-extension' || data.type !== 'stage' ||
      typeof data.id !== 'string' || data.id.length > 100) return;
  let result;
  try { result = await chrome.runtime.sendMessage({type:'stage', wishlist:data.wishlist}); }
  catch { result = {error:'The CRS extension is not ready. Reload this planner tab.'}; }
  window.postMessage({channel:'crs-planner-extension',type:'staged',id:data.id,
    ok:result?.ok === true,error:result?.error}, location.origin);
});
