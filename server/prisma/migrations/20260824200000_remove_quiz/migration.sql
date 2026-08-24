-- Quiz / Viktorina feature removed entirely (Learn's own Test block still exists).
-- Old AnswerAttempt rows with source='quiz' are historical and harmless (no FK
-- to QuizQuestion), but are cleared here too since the feature they recorded no
-- longer exists.
DELETE FROM "AnswerAttempt" WHERE "source" = 'quiz';

DROP TABLE "QuizQuestion";
