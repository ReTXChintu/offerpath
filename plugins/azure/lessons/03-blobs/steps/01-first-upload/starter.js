export async function saveInvoice(blobs, invoice) {
  const container = blobs.getContainerClient('invoices');
  await container.createIfNotExists();
  const text = JSON.stringify(invoice);
  await container.getBlockBlobClient(`${invoice.year}/${invoice.id}.json`).upload(text, text.length);
}

export async function listInvoices(blobs, year) {
  const list = [];
  for await (const item of blobs.getContainerClient('invoices').listBlobsFlat()) {
    list.push(item.name);
  }
  return list;
}
