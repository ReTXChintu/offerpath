import { matchTechnologies } from './lesson-technologies.js';

const catalogue = [
  { id: '1', name: 'JavaScript', slug: 'javascript' },
  { id: '2', name: 'TypeScript', slug: 'typescript' },
  { id: '3', name: 'Node.js', slug: 'nodejs' },
  { id: '4', name: 'React', slug: 'react' },
  { id: '5', name: 'Next.js', slug: 'nextjs' },
  { id: '6', name: 'MongoDB', slug: 'mongodb' },
  { id: '7', name: 'PostgreSQL', slug: 'postgresql' },
  { id: '8', name: 'Git', slug: 'git' },
  { id: '9', name: 'GitHub', slug: 'github' },
  { id: '10', name: 'Software Architecture', slug: 'software-architecture' },
];
const names = (topic: string) => matchTechnologies(topic, catalogue).map((t) => t.name);

describe('the technologies a lesson is about', () => {
  it('matches names as words, with a few short forms', () => {
    expect(names('JavaScript and TypeScript')).toEqual(['JavaScript', 'TypeScript']);
    expect(names('Node.js and Express.js')).toEqual(['Node.js']);
    expect(names('React.js and Next.js')).toEqual(['React', 'Next.js']);
    expect(names('MongoDB and SQL Databases')).toEqual(['MongoDB', 'PostgreSQL']);
    expect(names('Git and Version Control')).toEqual(['Git']);
    expect(names('Enterprise Application Architecture')).toEqual(['Software Architecture']);
  });

  it('matches nothing for a topic Learn has no technology for', () => {
    expect(names('Automated Testing')).toEqual([]);
    expect(names('AWS and Cloud Services')).toEqual([]);
  });
});
