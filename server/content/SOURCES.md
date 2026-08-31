# Where the vocabulary comes from

## units.json — the hand-authored corpus (179 words)

Written for this project against the Uzbek grade 5-6 English textbooks. Every
word has a checked Karakalpak and Uzbek translation, IPA and an example
sentence. These are the words students see today.

## cefrj-1.5.csv — CEFR-J Wordlist, version 1.6

**Source:** Tono, Yukio (ed.), CEFR-J Wordlist Version 1.6.
Tokyo University of Foreign Studies, Tono Laboratory.
<https://www.cefr-j.org/download.html>

**Licence:** free to use, including commercially, provided the source is
cited. This file and this note are that citation; it is also reproduced in the
app's About screen.

**Why this list:** it is graded A1-B2 against the CEFR and drawn from a corpus
of school textbooks, so its A1 band is what a beginner actually meets first
rather than what is merely frequent. Frequency-ordered lists (NGSL and
similar) put `however` and `system` near the top, which is right for reading
statistics and wrong for an eleven-year-old's first hundred words. NGSL was
also rejected for its share-alike licence.

**What we take from it:** the English headword, its CEFR level, and the
Threshold Level topic where the list supplies one. Nothing else — the list has
no Karakalpak or Uzbek, no IPA and no example sentences, and those are exactly
the fields a wrong guess would do damage in.

## cefrj-corpus.json — the importable units, built from the above

Produced by `scripts/buildCefrjCorpus.ts`; regenerate with:

    npx tsx scripts/buildCefrjCorpus.ts content/cefrj-1.5.csv content/cefrj-corpus.json

34 units, 1,369 words, grouped by Threshold Level topic and CEFR band. The
topic scheme is van Ek & Trim's Threshold Level, the wordlist's own — only the
14 categories it already uses, so the corpus stays on one taxonomy. The topic
names' Karakalpak and Uzbek labels are the one piece of authored language in
the file.

Imported by `scripts/importCorpus.ts`, which writes every word `reviewed:
false`. None of it reaches a student until a person has filled in the
translation and approved it.
