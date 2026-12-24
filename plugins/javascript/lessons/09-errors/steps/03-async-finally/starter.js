async function loadWithSpinner(ui, load) {
  ui.loading = true;
  ui.error = null;
  const data = await load();
  ui.data = data;
  ui.loading = false;
  return data;
}
