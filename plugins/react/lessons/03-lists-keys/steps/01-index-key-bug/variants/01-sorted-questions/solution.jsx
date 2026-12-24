import { useState } from 'react';

const QUESTIONS = [
  { id: 'q1', text: 'What is a closure?' },
  { id: 'q2', text: 'Explain the event loop' },
  { id: 'q3', text: 'Why keys in lists?' },
];

export default function QuestionList() {
  const [questions, setQuestions] = useState(QUESTIONS);

  return (
    <div>
      <button onClick={() => setQuestions([...questions].reverse())}>Newest first</button>
      <ul>
        {questions.map((q) => (
          <li key={q.id}>
            <label>
              <input type="checkbox" /> Done {q.text}
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
