export function createReportHandler({ renderPage }) {
  return async function eachMessage({ message }) {
    const { reportId, pages } = JSON.parse(message.value.toString());
    for (let page = 1; page <= pages; page++) {
      await renderPage(reportId, page);
    }
  };
}
