// Options: 'load-balancer', 'cache', 'cdn', 'queue', 'search-index', 'object-storage', 'read-replica'
export const choices = {
  profileReads: { pick: 'cache', why: 'Repeated reads are served from memory, so they skip the database.' },
  welcomeEmail: { pick: 'queue', why: 'A background worker sends it later and retries if the mail server is down.' },
  deadServer: { pick: 'load-balancer', why: 'It spreads requests and its health checks stop traffic to a dead server.' },
  photosWorldwide: { pick: 'cdn', why: 'Copies of the images sit at edge servers close to the users.' },
  searchPosts: { pick: 'search-index', why: 'An inverted index does full-text search with fuzzy matching for typos.' },
};
