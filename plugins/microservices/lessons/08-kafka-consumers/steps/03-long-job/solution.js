export function createReportHandler({ renderPage }) {
  return async function eachMessage({ message, heartbeat }) {
    const { reportId, pages } = JSON.parse(message.value.toString());
    for (let page = 1; page <= pages; page++) {
      await renderPage(reportId, page);
      await heartbeat();
    }
  };
}
