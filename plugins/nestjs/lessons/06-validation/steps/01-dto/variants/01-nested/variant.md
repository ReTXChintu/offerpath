A quiz has questions, and each question should be checked too. Now `{ "questions": [{ "text": 5 }] }` gets through: the rules inside `QuestionDto` never run.

Fix `CreateQuizDto` so each item of `questions` is validated by the rules of `QuestionDto`. An empty list and something that isn't a list are refused too. (JSON holds plain objects: the pipe has to be told which class each item is.)
