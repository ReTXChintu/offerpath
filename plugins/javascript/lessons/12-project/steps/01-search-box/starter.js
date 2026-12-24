function createSearchBox({ api, onResults, wait = 300 }) {
  return {
    type(text) {
      api(text).then(onResults);
    },
  };
}
