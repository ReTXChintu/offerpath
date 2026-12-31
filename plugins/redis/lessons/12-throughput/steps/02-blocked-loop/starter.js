export async function resizeAlbum(job, resize) {
  let made = 0;
  for (const image of job.data.images) {
    resize(image);
    made++;
    void job.updateProgress(made);
  }
  return made;
}
