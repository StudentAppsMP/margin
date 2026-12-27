# Margin

Answers the professor's questions, explains core concepts and corrects the transcript while a lecture is still going. The transcript is written letter by letter beside the notes. **Best question** (or Q) shows the one question most worth asking at that moment.

## Get it

- **Mac and Windows app:** press **Get the app** on [the website](https://studentappsmp.github.io/margin/). The app isn't signed by Apple or Microsoft, so the first start needs one more step. Windows: **More info**, then **Run anyway**. Mac: open it once, then **System Settings, Privacy & Security, Open Anyway**.
- **Android app:** open [the website](https://studentappsmp.github.io/margin/) on your phone and press **Get the app**, then open the downloaded Margin.apk and allow the installation. It has the ChatGPT login and keeps listening behind other apps and with the screen off. Needs Android 10 or newer.
- **iPhone:** in Safari, press **Share**, then **Add to Home Screen**. Apple allows no app from a website, and a ChatGPT plan can't be used there; an API key can.
- **Website:** open it in Chrome or Edge, on a laptop or a phone. **Install as an app** in the sidebar gives it a window of its own.

## Your own AI

The transcript works without any account. AI notes, answers and corrections need an AI account of yours, which you connect under **Connect your AI**:

| | Website | Apps for Android, Mac and Windows |
| --- | --- | --- |
| ChatGPT | OpenAI API key | log in with your ChatGPT plan, or an API key |
| Claude | opens Margin on claude.ai, on your Claude plan, or an API key | the same |
| Grok | xAI API key | log in with your SuperGrok or X Premium plan (Mac and Windows only), or an API key |
| Gemini | API key | API key |
| OpenRouter, Mistral, DeepSeek, Groq, Together AI, Cerebras, Fireworks | API key | API key |
| any other service that speaks the OpenAI format, also one on your own computer | address and API key | the same |

These are the ways each company allows. OpenAI lets [open-source apps on your computer](https://developers.openai.com/siwc/token-sharing-open-source) use your ChatGPT plan, but websites only with its approval. Anthropic doesn't let other apps use a Claude plan, so a Claude plan only works on Margin's page on claude.ai. xAI's login comes with its free program [Grok Build](https://docs.grok.com/build/overview), which has a mode for other apps: install it once, and Margin asks it questions with everything but writing text switched off. An API key is billed separately from any plan. Google also has free Gemini keys, with a daily limit: when the better model's share is used up, or it is slow to start, Margin goes on with the light one.

**API keys** takes any number of keys, from one service or several, and numbers them. Margin asks with key 1. When that one is used up, busy or no longer valid, the next one carries on at once, and key 1 is used again as soon as it works. The arrows change the order, and several keys can be pasted at once. Press a key's name to give it one of your own. Google [counts its limits per project](https://ai.google.dev/gemini-api/docs/rate-limits), not per key, so several Gemini keys from one project run out together, and its [terms](https://developers.google.com/terms) forbid getting around the limits.

Before it says **Successfully connected**, Margin asks the service a real question, so an account that is valid but not allowed to answer shows up at once, with the reason.

On the website the keys are kept in your browser and each is sent only to the service it belongs to. In the app the operating system encrypts them, and the page inside the app never sees more than the last four characters. Only if you sign in to a Margin account are they stored there too, encrypted.

The same place counts what has been used: this lecture, today, this month and in all, in tokens, by kind of work.

## A Margin account

**Sign in** asks for your email address and sends a code to it. The first time, this makes the account. Lectures then follow you to every device, and what you do offline is saved later.

Your API keys can stay connected with the account, in their order; they are stored encrypted. A login with ChatGPT or Grok belongs to its computer and stays there, and a Claude plan can't be connected to other programs. Switch off **Keep my keys in my Margin account** to keep them in one browser tab.

## Meetings

Choose **Meeting** on the start page, or press M. Margin then writes minutes instead of lecture notes: each agenda point with its time, and beside them what is **to do** (who, and by when), what was **decided**, and what is **still open**. There are no suggested questions and no instant answers. Tick off a task, or take out an item that is wrong; it doesn't come back. **Copy** gives the outcome as text for an email, **Download** the whole meeting as Markdown.

**Who is speaking** stands above their words, as Speaker 1, Speaker 2 and so on. Press a speaker to give them a name; it then replaces the number in the transcript, the minutes and the to-dos. If one person was split in two, give both the same name. When somebody introduces themselves, the AI suggests the name, marked with a question mark until you confirm it. The first speakers appear after about ten seconds, and the marks are put right as more is heard.

The voices are compared on your device and the sound isn't sent anywhere for it. Nothing about a voice is saved, so after closing Margin the same person can come back under a new number. In our tests with 16 recordings of meetings and broadcasts, about nine in ten moments went to the right person. It is worse when people talk over each other, sit far from the microphone or sound alike. It works with captions "On this device", and on computers also with the browser's speech service. On claude.ai, Claude's dictation gives Margin no sound, so there are no speakers with it. The first meeting downloads about 34 MB more.

A name or a date stands beside a task only if it was said aloud or given by you. Get everyone's agreement before you start.

## Asking Margin

**Ask Margin** (or C) is a chat beside the notes. It knows this lecture's transcript, notes and answers, and what earlier lectures of the same course explained, and says when something comes from general knowledge instead. Its answers can link to a moment in the lecture. The chat is saved with the lecture and is part of its download. The transcript above it stays small; press T or the corner button to see more of it.

## Program and subject

**Program and subject**, below the title, tell Margin which words to expect. It knows eight Luiss programs, 21 subjects and about 8,600 names, theories and terms, English, Italian and Latin. When one is misheard, it is put right in the page as the words come in, without waiting for the AI, and the AI gets the likeliest candidates for what is less clear. Pressing a corrected word brings back what was heard. Choosing the subject works better than "All subjects". The subject is remembered for each course. The mishearings were learnt by having three computer voices read the difficult terms to the recogniser; for lectures in another language than English only names are put right this way.

To correct what was heard wrongly, select the words in the transcript, press **Correct** and write what was said. A name or special term is then right everywhere in that lecture, also when it is said again; an ordinary word changes only in that place.

To delete something from a transcript, select the words and press **Delete**, during a lecture or afterwards. In the opened transcript each passage also has a bin, and the bin at the top deletes the whole transcript but keeps the notes. When words or a passage are deleted, notes, questions, answers and chat messages that repeat them are deleted too. This is matched by wording, so check the notes if it matters. Undo stays on screen for eight seconds. Copies you already downloaded don't change.

## Formulas

Notes, answers and the chat write maths properly: superscripts, fractions, roots, sums and Greek letters. A formula the professor says aloud, such as "U is equal to X squared plus Y", is set as a formula in the transcript once the passage is finished; point at it to read the words. Downloads keep the LaTeX between dollar signs, which Obsidian, Notion and others show as maths.

## Drawings

When a topic is easier to see than to read, the notes draw it: curves such as indifference curves with their budget line, or supply and demand with a tax, bars for amounts that were said, steps, and tables. Formulas worth knowing stand above it, each with what its symbols mean. In the chat, **Draw it** does the same for whatever is being taught. Graphs are sketches unless they carry numbers. The AI only describes a drawing. Margin works out where the curves meet or touch, leaves out a drawing that doesn't add up, and shows bars in the notes only for numbers from the lecture. A drawing can still be wrong, like the rest of the notes. Downloads contain graphs as pictures.

The notes of a topic grow: new key points, formulas and drawings are added below what is already there.

## Answers and corrections

Misheard words are put right from what the lecture is about, usually within two seconds and while the professor is still talking: in a lecture on Cobb-Douglas, "the YouTube function" becomes "the utility function". Click a corrected word to see or restore what was heard.

When the professor asks the room a question, **Answer** shows a short answer to it from a fast model, which is begun while the question is still being asked. It leaves the card when the professor answers it or moves on; the arrows bring it back. The thorough model checks it a little later and improves it, or replaces it with the professor's own answer. Press A for an answer to whatever was asked last, and the arrows for earlier questions.

A word is only replaced by one that sounds alike, and numbers are never changed.

## While you do something else

On a laptop Margin keeps listening when another tab or app is in front. Keep its tab open and the laptop awake. If a headset is unplugged, the computer's own microphone takes over, and when no sound comes in for half a minute, Margin says so. Phones may take the microphone away from a web page when you switch apps; Margin then carries on when you return and marks how much was missed.

## Courses

Add a course in the sidebar and pick it before you press Start. Margin keeps a short record of what each lecture explained or answered, and gives it to the AI in later lectures of that course, so those questions aren't suggested again. Deleting a course keeps its lectures. **Download notes** saves every lecture of a course, with notes, questions and full transcripts, as one Markdown file.

The search looks through everything that was said, noted, answered and chatted, with or without accents. A result opens at the moment it was found.

Pause a lecture to look at another one, then press **Go back to it**. A question stays for one more minute after the professor changes topic. Press ? for keyboard shortcuts.

**Change the look** offers eight seasonal looks and eight for all year. By default the look follows the calendar. The dates are in `public/look.js`, the pictures in `public/scenes.js`, and the colours at the top of `public/style.css`.

## What happens to your data

- **Audio** in English is recognised on your device and goes nowhere. For other languages the website uses the recogniser of Chrome or Edge, which sends audio to the browser's maker. The app has no such recogniser, so it understands English only.
- **Transcript text** is sent to the AI you connected: the newest passages, a few before them, a running summary, and what earlier lectures in the same course already covered. What a service does with it is up to its terms; Google may use what is sent with a free key to improve its products.
- **The speech model** of the website is downloaded from Hugging Face on the first visit and then kept in the browser.
- **Deleted parts** of a transcript leave this browser's storage at once and are not sent to the AI again. What was already sent can't be called back.
- **Without a Margin account**, lectures are saved as text in this browser or app only. Delete them from the course page.
- **With a Margin account**, lectures, courses, notes and answers are also stored in a database in Frankfurt, where only your account can reach them. What you delete on one device is deleted on all. **Delete account** removes everything.

Ask before you transcribe a lecture. Some universities and countries require permission.

Everyone agrees to the [terms of service](https://studentappsmp.github.io/margin/terms.html) before using Margin. Their text is in `public/terms.html`. After a change that matters, raise `VERSION` in `public/agree.js`, and Margin asks everyone again.

## How it works

| File | Job |
| --- | --- |
| `public/sources.js` | The microphone, and the ways to get words |
| `public/download.js` | Downloads the app for the visitor's computer from the `downloads` branch |
| `app/grok.js` | Grok on the person's plan, through Grok Build |
| `public/providers.js` | Talking to Claude, OpenAI, Gemini and Grok: requests, prices, errors |
| `public/shelf.js` | Lectures on this device |
| `public/sync.js`, `public/member.js`, `app/member.js` | The Margin account: sign-in, and keeping devices alike |
| `cloud/` | The service behind accounts, and its database |
| `public/account.js`, `public/usage.js` | Connecting an AI, and counting what it used |
| `public/brain.js` | What the AI is asked to do, whichever one it is |
| `app/` | The Mac and Windows app: window, encrypted keys, sign-in with ChatGPT |
| `server.js`, `scripts/site.js` | Trying the page on this computer, and making the website |
| `public/listen.js`, `public/engine/` | The recogniser that runs inside the page |
| `words/luiss.md` | The programs, their subjects and the words of each. Edit it, then run `npm run words` |
| `public/terms.js`, `public/study.js` | Finding those words when they were misheard, and the choice of program and subject |
| `public/cut.js` | Deleting from a transcript, and from the notes what rests on it |
| `public/meeting.js` | Meetings: the prompts, the checks, to-dos, decisions and open points |
| `public/voices.js`, `voice-worker.js`, `speakers.js` | Who is speaking in a meeting: the reckoning, the worker that listens, and its place in the page |
| `public/lecture.js` | Transcript, questions, and when to ask the AI |
| `public/full.js` | Filling the whole screen (F) |
| `public/welcome.js`, `public/welcome.css` | The front page of the website, before the terms. Its text is in `public/index.html` |
| `public/chat.js` | What the chat sends to the AI, and how its answer is read |
| `public/search.js` | Searching the saved lectures |
| `public/pick.js` | The menus |
| `public/maths.js`, `public/maths/` | Finding and setting formulas |
| `public/figure.js` | Describing, checking and making drawings |
| `public/alive.js` | The moving start page of each look. It stops during a lecture |
| `public/settle.js` | Updates a card without rebuilding it, so nothing flickers |
| `public/quick.js` | Noticing a question, the fast answer, and finding misheard words |
| `public/insights.js` | The prompt, and the checks on every answer |

Margin asks each service's cheapest model, and keeps what it sends small: about 4,000 tokens for a minute of lecture. The AI is first asked for notes after about 45 finished words, then after about 200 new ones, at most every 70 seconds. A request carries at most about 700 new words. If more is waiting, for example because the AI was connected late, it catches up from the beginning in steps, and after the end of a lecture it goes on until everything is explained. It gets the new passages, a short running summary, and the few earlier lines that fit them. Misheard words of the subject are put right at once from the word lists, without any AI. Every 110 words or so the AI reads the new stretch for sense. An explanation that cites a passage that doesn't exist, or a question quoting something the professor never said, is dropped. The models are named at the top of each service in `public/providers.js`.

## Work on it

You need [Node.js](https://nodejs.org) 22 or newer.

```
npm install
npm run page-engine   # once: gets the speech recogniser, about 86 MB
npm start             # the page at http://localhost:4780
npm run app           # the same in the app
npm test
npm run site          # makes site/, for any static host
npm run dist          # makes the installer for the system you are on
```

For GitHub Pages, run `npm run site`, then `node scripts/pages.js`, and push `site/` as the `site` branch.

Pushing a tag such as `v2.0.0` builds the Windows and Mac apps on GitHub and puts them on the Releases page.

### The Android app

`android/` holds a small app that shows the same page as the website. `app/accounts.js`, `app/chatgpt.js` and `app/member.js`, which keep the keys and logins on a computer, run there too, in a second view that is never shown; `android/core/node.js` gives them the few parts of Node they use, on top of `Core.java`.

```
npm run page-engine
npm run android            # dist/Margin.apk. Needs ANDROID_HOME and Java 17 or newer
npm run android -- --test  # one that `node test/android.js` can try on a connected phone or an emulator
```

Every push to `main` that changes the app builds it on GitHub, tries it on an emulated phone, and leaves the unsigned build on the branch `android-build`. Sign that one and put it on the branch `downloads` as `android/Margin.apk`, which is where the website's button leads. Every version must be signed with the same key, or phones refuse the update. The key is not in this repository: lose it, and everyone has to uninstall before they can update.

## Credits

The recogniser inside the page is [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) (Apache-2.0) with the English community model from [Kroko ASR](https://huggingface.co/Banafo/Kroko-ASR) by Banafo (CC-BY-SA).

Speakers are told apart with the segmentation model of [pyannote](https://huggingface.co/pyannote/segmentation-3.0) (MIT, Copyright 2022 CNRS) and the voice model CAM++ of [3D-Speaker](https://github.com/modelscope/3D-Speaker) (Apache-2.0), run by [ONNX Runtime Web](https://onnxruntime.ai) (MIT).

Formulas are set by [Temml](https://temml.org) (MIT) in the STIX Two Math font (SIL Open Font License).

The ordinary English words in `words/common.txt` come from SCOWL, Copyright 2000-2016 Kevin Atkinson; see `words/COPYRIGHT-wordlist.txt`.
