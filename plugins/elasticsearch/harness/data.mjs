// The sample data of the lessons. Always the same: no dates of today, no chance.

const product = (sku, name, brand, category, price, stock, sold, rating, released, tags, description) => ({ sku, name, brand, category, price, stock, sold, rating, released, tags, description });

/** A small shop for desks: 24 products. */
export const products = [
  product('kb-01', 'Mechanical keyboard with brown switches', 'Keyra', 'keyboards', 89.9, 12, 310, 4.6, '2026-01-15', ['mechanical', 'usb-c'], 'A quiet mechanical keyboard for long days of typing.'),
  product('kb-02', 'Wireless keyboard', 'Keyra', 'keyboards', 34.5, 40, 920, 4.1, '2026-02-20', ['wireless', 'bluetooth'], 'Light and cheap. One battery lasts a year.'),
  product('kb-03', 'Compact wireless keyboard for tablets', 'Foldo', 'keyboards', 29, 0, 150, 3.8, '2025-11-03', ['wireless', 'bluetooth', 'travel'], 'Folds in half and fits in a coat pocket.'),
  product('kb-04', 'Keyboard wrist rest', 'Deskly', 'accessories', 14.9, 85, 410, 4.3, '2025-09-12', ['ergonomic'], 'Soft foam in front of the keyboard keeps your wrists straight.'),
  product('ms-01', 'Wireless mouse', 'Klikk', 'mice', 19, 64, 1480, 4.2, '2025-06-03', ['wireless'], 'A small wireless mouse for every day.'),
  product('ms-02', 'Gaming mouse with cable', 'Klikk', 'mice', 59.99, 7, 260, 4.7, '2026-04-30', ['gaming', 'wired'], 'Eight buttons, a light shell and a very fast sensor.'),
  product('ms-03', 'Vertical mouse', 'Ergono', 'mice', 44, 18, 95, 4.4, '2026-05-18', ['ergonomic', 'wireless'], 'Hold it like a handshake. Good for a tired wrist.'),
  product('ms-04', 'Mouse pad XL', 'Deskly', 'accessories', 12, 120, 700, 4.5, '2025-03-22', ['desk'], 'Room for a keyboard and a mouse. Washable.'),
  product('st-01', 'Laptop stand', 'Deskly', 'stands', 45, 3, 530, 4.6, '2025-10-01', ['aluminium', 'desk'], 'Aluminium stand that lifts the screen to your eyes.'),
  product('st-02', 'Folding laptop stand for travel', 'Foldo', 'stands', 25.5, 31, 180, 4, '2026-03-09', ['travel', 'aluminium'], 'Flat as a pencil when folded. Holds laptops up to 15 inches.'),
  product('st-03', 'Monitor arm', 'Ergono', 'stands', 99, 9, 140, 4.8, '2026-02-02', ['desk', 'ergonomic'], 'Clamps to the desk and moves the monitor with one finger.'),
  product('ca-01', 'USB-C cable, 2 metres', 'Voltix', 'cables', 9.5, 200, 2600, 4.4, '2024-12-31', ['usb-c'], 'For charging and data. Braided, so it does not tangle.'),
  product('ca-02', 'USB-C cable, 0.5 metres', 'Voltix', 'cables', 6.9, 150, 900, 4.3, '2024-12-31', ['usb-c', 'travel'], 'The short one for a power bank.'),
  product('ca-03', 'HDMI cable', 'Voltix', 'cables', 11, 75, 480, 4.1, '2025-02-14', ['video'], 'Connects a laptop to a screen in 4K.'),
  product('hb-01', 'USB-C hub with seven ports', 'Voltix', 'hubs', 49, 22, 610, 4.2, '2025-08-25', ['usb-c', 'travel'], 'HDMI, network, card reader and charging in one small hub.'),
  product('hp-01', 'Noise cancelling headphones', 'Sono', 'audio', 149, 5, 340, 4.7, '2026-04-11', ['wireless', 'bluetooth'], 'Headphones that cancel the noise of a train or an open office.'),
  product('hp-02', 'Wired headphones', 'Sono', 'audio', 39, 44, 290, 4, '2025-01-20', ['wired'], 'Clear sound, a long cable and no battery to charge.'),
  product('hp-03', 'Wireless earbuds', 'Sono', 'audio', 69, 0, 1120, 3.9, '2026-06-06', ['wireless', 'bluetooth', 'travel'], 'Small earbuds with a charging case.'),
  product('wc-01', 'Webcam, full HD', 'Klikk', 'video', 55, 16, 520, 3.7, '2025-05-05', ['video', 'usb-c'], 'A sharp picture, also in a dark room.'),
  product('wc-02', 'Webcam cover', 'Deskly', 'accessories', 3.5, 300, 860, 4.1, '2024-10-10', ['privacy'], 'Slides over the camera. Three in a pack.'),
  product('lt-01', 'Desk lamp', 'Lumo', 'lighting', 38, 27, 330, 4.5, '2025-11-29', ['desk'], 'Warm light in the evening, cold light in the morning.'),
  product('lt-02', 'Monitor light bar', 'Lumo', 'lighting', 52, 11, 75, 4.6, '2026-06-20', ['desk', 'usb-c'], 'Lights the desk and not the screen.'),
  product('ch-01', 'Office chair', 'Ergono', 'furniture', 289, 4, 60, 4.3, '2025-07-07', ['ergonomic'], 'Supports the lower back. Arms, seat and head can all be moved.'),
  product('ch-02', 'Chair cushion', 'Deskly', 'furniture', 24, 38, 210, 3.6, '2025-12-12', ['ergonomic'], 'Makes a hard chair bearable.'),
];
/** The mapping the lessons use when the mapping isn't the subject. */
export const productMappings = {
  dynamic: 'strict',
  properties: {
    sku: { type: 'keyword' },
    name: { type: 'text', fields: { raw: { type: 'keyword' } } },
    brand: { type: 'keyword' },
    category: { type: 'keyword' },
    price: { type: 'scaled_float', scaling_factor: 100 },
    stock: { type: 'integer' },
    sold: { type: 'integer' },
    rating: { type: 'float' },
    released: { type: 'date' },
    tags: { type: 'keyword' },
    description: { type: 'text', analyzer: 'english' },
  },
};

/** A small, repeatable "random": the same numbers on every computer. */
export function dice(seed) {
  let a = seed >>> 0;
  return (n) => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
  };
}

const COMPANIES = ['Northwind Labs', 'Blue Harbor', 'Café Digital', 'Pixel & Co', 'Kite Systems', 'Maple Data', 'Orbit Health', 'Tern Logistics', 'Zürich Cloud', 'Lantern AI', 'Peppercorn', 'Quay Payments'];
const PLACES = [['Berlin', 'Germany'], ['Zürich', 'Switzerland'], ['Bengaluru', 'India'], ['Ahmedabad', 'India'], ['London', 'United Kingdom'], ['Amsterdam', 'Netherlands'], ['Austin', 'United States'], ['Toronto', 'Canada']];
const ROLES = [
  ['Node.js developer', ['Node.js', 'TypeScript', 'PostgreSQL'], 'You build REST and GraphQL APIs in TypeScript and keep them fast.'],
  ['Senior backend engineer', ['Node.js', 'Kafka', 'PostgreSQL', 'Kubernetes'], 'You own services that talk over events, from design to on-call.'],
  ['React developer', ['React', 'TypeScript', 'CSS'], 'You build accessible interfaces together with our designers.'],
  ['Full-stack developer', ['React', 'Node.js', 'MongoDB', 'TypeScript'], 'You ship features end to end, from the database to the browser.'],
  ['Platform engineer', ['Kubernetes', 'Terraform', 'Go'], 'You run our clusters and make deployments boring.'],
  ['C++ engineer', ['C++', 'Linux'], 'You write low-latency software close to the hardware.'],
  ['C# developer', ['C#', '.NET', 'SQL Server'], 'You maintain and modernise our billing system.'],
  ['Data engineer', ['Python', 'Spark', 'Elasticsearch'], 'You move data into search and reports, reliably.'],
  ['Search engineer', ['Elasticsearch', 'Java', 'Python'], 'You improve ranking and relevance for millions of queries.'],
  ['Engineering team lead', ['Node.js', 'AWS', 'Leadership'], 'You lead five developers, review code and plan the work.'],
];
/** 240 job postings, as documents of a search index or rows of a database. */
export function jobs(n = 240) {
  const roll = dice(20260101);
  return Array.from({ length: n }, (_, i) => {
    const [title, skills, text] = ROLES[roll(ROLES.length)];
    const [city, country] = PLACES[roll(PLACES.length)];
    const low = 30 + roll(60);
    const company = COMPANIES[roll(COMPANIES.length)];
    const remote = roll(3) === 0;
    const high = low + 5 + roll(30);
    const posted = new Date(Date.UTC(2026, 0, 1) + roll(180) * 86_400_000 + roll(86_400) * 1000).toISOString();
    return {
      id: `job-${String(i + 1).padStart(3, '0')}`,
      title,
      company,
      city,
      country,
      remote,
      salary_min: low * 1000,
      salary_max: high * 1000,
      skills,
      posted,
      updated: posted,
      applicants: roll(200),
      description: text,
    };
  });
}

/** The index of the project, as its first step asks for it. The later steps use this one. */
export const jobsIndex = {
  settings: {
    number_of_replicas: 0,
    analysis: {
      char_filter: { languages: { type: 'mapping', mappings: ['C++ => cplusplus', 'c++ => cplusplus', 'C# => csharp', 'c# => csharp'] } },
      filter: {
        english_stems: { type: 'stemmer', language: 'english' },
        beginnings: { type: 'edge_ngram', min_gram: 2, max_gram: 15 },
        job_synonyms: { type: 'synonym_graph', synonyms: ['js, javascript', 'k8s, kubernetes'] },
      },
      analyzer: {
        job_text: { type: 'custom', char_filter: ['languages'], tokenizer: 'standard', filter: ['lowercase', 'asciifolding', 'english_stems'] },
        job_search: { type: 'custom', char_filter: ['languages'], tokenizer: 'standard', filter: ['lowercase', 'asciifolding', 'job_synonyms', 'english_stems'] },
        suggest: { type: 'custom', tokenizer: 'standard', filter: ['lowercase', 'asciifolding', 'beginnings'] },
        suggest_search: { type: 'custom', tokenizer: 'standard', filter: ['lowercase', 'asciifolding'] },
      },
    },
  },
  mappings: {
    dynamic: 'strict',
    properties: {
      id: { type: 'keyword' },
      title: { type: 'text', analyzer: 'job_text', search_analyzer: 'job_search', fields: { raw: { type: 'keyword' }, suggest: { type: 'text', analyzer: 'suggest', search_analyzer: 'suggest_search' } } },
      company: { type: 'text', analyzer: 'job_text', search_analyzer: 'job_search', fields: { raw: { type: 'keyword' } } },
      city: { type: 'keyword' },
      country: { type: 'keyword' },
      remote: { type: 'boolean' },
      salary_min: { type: 'integer' },
      salary_max: { type: 'integer' },
      skills: { type: 'keyword' },
      posted: { type: 'date' },
      updated: { type: 'date' },
      applicants: { type: 'integer' },
      description: { type: 'text', analyzer: 'job_text', search_analyzer: 'job_search' },
    },
  },
};
