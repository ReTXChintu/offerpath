async function loadWithSpinner(ui, load) {
  ui.loading = true;
  ui.error = null;
  try {
    const data = await load();
    ui.data = data;
    return data;
  } catch (err) {
    ui.error = err.message;
    return null;
  } finally {
    ui.loading = false;
  }
}
