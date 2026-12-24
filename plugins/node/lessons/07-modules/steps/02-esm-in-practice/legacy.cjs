// An old CommonJS module, as many npm packages still are.
module.exports = {
  version: '2.4.1',
  slugify: (text) => String(text).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
};
