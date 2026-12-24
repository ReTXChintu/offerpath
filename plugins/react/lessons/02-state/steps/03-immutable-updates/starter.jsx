import { useState } from 'react';

export default function SkillList() {
  const [skills, setSkills] = useState(['React', 'Node.js']);
  const [draft, setDraft] = useState('');

  function add() {
    skills.push(draft.trim());
    setSkills(skills);
    setDraft('');
  }

  function remove(skill) {
    skills.splice(skills.indexOf(skill), 1);
    setSkills(skills);
  }

  return (
    <div>
      <ul>
        {skills.map((s) => (
          <li key={s}>
            {s} <button onClick={() => remove(s)}>Remove {s}</button>
          </li>
        ))}
      </ul>
      <input aria-label="New skill" value={draft} onChange={(e) => setDraft(e.target.value)} />
      <button onClick={add}>Add</button>
    </div>
  );
}
