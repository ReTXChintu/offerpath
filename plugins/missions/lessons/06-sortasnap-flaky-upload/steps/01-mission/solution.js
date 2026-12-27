async function upload(pieces, send) {
  const sendOne = async (piece) => {
    let lastError;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await send(piece);
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError;
  };
  return Promise.all(pieces.map(sendOne));
}
