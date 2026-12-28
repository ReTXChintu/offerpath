// Options: 'load-balancer', 'cache', 'cdn', 'queue', 'search-index', 'object-storage', 'read-replica'
export const choices = {
  profileReads: { pick: 'read-replica', why: '' },
  welcomeEmail: { pick: 'cache', why: '' },
  deadServer: { pick: 'load-balancer', why: '' },
  photosWorldwide: { pick: 'object-storage', why: '' },
  searchPosts: { pick: 'read-replica', why: '' },
};
