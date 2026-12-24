export default function JobCard({ title, company, salary, children }) {
  return (
    <article>
      <h3>{title}</h3>
      <p>{company}</p>
      <p>Salary: {salary ? salary : 'not listed'}</p>
      {children}
    </article>
  );
}
