<div align="center">

# HookDNA

### Find out which hooks work on your channel. Then get next week's videos planned around them.

Free and open source, for faceless YouTube Shorts, Reels and TikTok channels.<br>
Runs on your own computer. No account. Works without AI, or with Claude, Gemini or a small local model.

**[▶ Try it in your browser](https://codewithnitish01.github.io/HookDNA/?demo)** · **[⬇ Download for Windows](https://github.com/codeWithNitish01/HookDNA/releases/latest/download/HookDNA.exe)** · [Install](#install) · [See it work](#see-it-work) · [The team](#the-team) · [Channel packs](#13-channel-packs) · [Questions](#questions)

[![Tests](https://github.com/codeWithNitish01/HookDNA/actions/workflows/test.yml/badge.svg)](https://github.com/codeWithNitish01/HookDNA/actions/workflows/test.yml)
![Python 3.9+](https://img.shields.io/badge/python-3.9%2B-ff5a3c)
![No dependencies](https://img.shields.io/badge/dependencies-none-a8e6d8)
![MIT licence](https://img.shields.io/badge/licence-MIT-f7ebe2)

![Choosing a channel type in HookDNA and getting a full week of video ideas](docs/img/week.gif)

*From an empty start to a planned week, with no AI and no keys.*

</div>

## Why

Plenty of tools can **make** a faceless video. The hard part is knowing **what** to make, and why the last one did well.

| Guessing | With HookDNA |
| --- | --- |
| "Questions in titles work, I think" | "45 of your posts with it did 1.93 times as well as the rest" |
| Copying whatever is trending | Taking apart *why* it worked, and using that on your own topic |
| A blank page every Monday | A week of ideas, each with a shot list by the second |
| Advice from someone else's channel | Proof from yours, and a warning when it could be luck |

It works next to any video tool you already use.

> **New project.** It has automatic tests, but few real channels have used it yet. [Tell us](https://github.com/codeWithNitish01/HookDNA/issues) what breaks.

## See it work

**1. See what works, with the proof.** Every hook is compared on your own posts. You say yes or no, and every change can be undone.

![Approving a suggested change on the Factors page, with the evidence beside each hook](docs/img/proof.gif)

**2. Open an idea and make it.** Shots by the second, look, voice, sound and a check before posting. Copy the brief into your editor or AI tool.

![Opening a planned idea, reading the shot list and copying the brief](docs/img/make.gif)

**3. Stay in charge.** Each step can be off, ask you first, or run by itself.

**4. Show what works.** One tap makes a picture of your best hooks. It holds no views, titles or channel name.

<p align="center"><img src="docs/img/share.jpg" width="300" alt="Picture with three hooks and how many times better they did than usual"></p>

| Your week | Your controls |
| --- | --- |
| ![Week plan with approved and new ideas](docs/img/plan.jpg) | ![Controls for each automatic step](docs/img/controls.jpg) |
| **What others did well** | **Every post, compared fairly** |
| ![Studied videos with their opening, structure and ending](docs/img/research.jpg) | ![Table of posts, each against the usual result on its platform](docs/img/videos.jpg) |

<p align="center"><img src="docs/img/phone-home.jpg" width="240" alt="Home on a phone"> &nbsp; <img src="docs/img/phone-plan.jpg" width="240" alt="Plan on a phone"></p>

*All pictures show the built-in sample. Its numbers are made up.*

## The team

Each step has its own worker. The two that need AI can each use a different one.

```mermaid
flowchart LR
    S["🔎 Scout<br>finds videos taking off"] --> R["🧬 Researcher<br>works out why"]
    R --> P["🗓️ Planner<br>fills your week"]
    P --> Y["🎬 You<br>make and post"]
    Y --> T["📈 Trainer<br>learns from your results"]
    T --> P
```

| Worker | Job | Runs on |
| --- | --- | --- |
| **Scout** | Looks for this week's most viewed short videos on your topics | YouTube's official search, with your free key |
| **Researcher** | Takes a video apart: opening, structure, ending, reusable hooks | Gemini, a local model, or Claude |
| **Trainer** | Learns from your numbers which hooks work, and when it could be luck | Plain maths, no AI |
| **Planner** | Writes ideas around the hooks that work for you | Gemini, a local model, Claude, or the built-in packs |

### Choose the brain

| Brain | Cost | Good to know |
| --- | --- | --- |
| None | Free | Packs, measuring, goals and a full week of starter ideas all work |
| Google Gemini | Has a free tier | Your own key. Can watch public YouTube videos |
| Local model, through [Ollama](https://ollama.com) | Free | Private. Tried with `qwen3.5:2b`: good enough to study and draft, but it gets facts wrong, so check every idea |
| Claude Code or the Claude app | Your own plan | Connects over MCP. Works when you ask it to |

A good mix: Gemini as researcher, because it can watch, and Claude as planner.

## Install

**Only want a look?** [Open it in your browser](https://codewithnitish01.github.io/HookDNA/). You can really use it there: your numbers stay in that browser. For AI, automatic search and the daily run, install it.

### Windows

**[⬇ Download HookDNA.exe](https://github.com/codeWithNitish01/HookDNA/releases/latest/download/HookDNA.exe)** (about 10 MB) and double-click it. That is all: no Python, no setup.

The file is not signed, so Windows may show a blue warning the first time: choose **More info**, then **Run anyway**. If your browser stops the download, choose **Keep**. The file is [built by GitHub from this code](.github/workflows/windows.yml), so you can check what is in it.

Your browser opens by itself. Keep the small black window open while you use HookDNA; closing it stops the program.

<details>
<summary><b>Or run it from the code, with Python</b></summary>

1. Install [Python](https://www.python.org/downloads/) 3.9 or newer and tick **Add python.exe to PATH**.
2. [Download the code](https://github.com/codeWithNitish01/HookDNA/archive/refs/heads/main.zip), right-click the zip and choose **Extract All**.
3. Open the folder and double-click **start.bat**.
</details>

### Mac and Linux

```sh
git clone https://github.com/codeWithNitish01/HookDNA.git
cd HookDNA
sh start.sh
```

<details>
<summary><b>Android, with Termux</b></summary>

Install [Termux](https://f-droid.org/packages/com.termux/), then:

```sh
pkg install python git
git clone https://github.com/codeWithNitish01/HookDNA.git
cd HookDNA
sh start.sh
```

Open the address it shows. Android may stop it in the background unless you turn off battery limits for Termux. Not tested on a real phone yet.
</details>

<details>
<summary><b>iPhone and iPad</b></summary>

Use the [browser version](https://codewithnitish01.github.io/HookDNA/). In Safari, choose **Share**, then **Add to Home Screen**.
</details>

### Your first 10 minutes

1. **Answer five short questions.** Pick a pack, and most is filled in. You get a planned week.
2. **Open Plan**, tap an idea, change what you like and approve it.
3. **Press Copy the brief** and make the video with your usual tool.
4. **Open Connect** and add the export file of your platform. The steps for each one are on that page. A video posted under the title of its idea is linked to it by itself.
5. **After 5 posts with a hook and 5 without**, Factors starts to show what works for you.

Then add your export once a week. That is the whole routine.

### Connect more

| Connect | Where to get it | What you gain |
| --- | --- | --- |
| Your numbers | An export from YouTube Studio, Meta Business Suite or TikTok Studio | Proof of what works |
| YouTube key | [Google Cloud](https://console.cloud.google.com/projectcreate), free | The Scout |
| Gemini key | [Google AI Studio](https://aistudio.google.com/apikey), free tier | A researcher that can watch |
| Local model | [Ollama](https://ollama.com/download), then `ollama pull qwen3.5:2b` | Private AI, about 3 GB to download |
| Claude | One line, shown in **Connect** | Claude reads your numbers and fills your plan |

Every guide is also inside the app, step by step.

## 13 channel packs

A pack brings topics, idea shapes, hooks and a filming guide. None needs a face.

| Pack | What it is | A first idea |
| --- | --- | --- |
| 🗺️ **Maps and sizes** | Countries and distances on a moving map | How big is Greenland really? |
| ⚙️ **How things work** | Everyday objects opened up | What happens inside zips? |
| 📜 **History stories** | True stories with maps and old pictures | The day everything changed for lost cities |
| ⚖️ **This or that** | Two things side by side, one clear answer | Gold and silver: which one wins? |
| ❓ **Guess it** | Fast quizzes people play along with | Can you guess these flags? |
| 🦊 **Folk tales** | Short animated tales, old or new | The bargain with a clever fox |
| 🌙 **Scary stories** | Original fiction for the dark | The rule about the last train |
| 🪐 **Space and big science** | Huge things made small enough to picture | How far away is the Moon? |
| 🪙 **Money explained** | Money ideas with coins and drawings | A loan with coins on a table |
| 📱 **Screen tips** | Phone and computer tricks | Fix phone storage in 20 seconds |
| 🍞 **Hands-only recipes** | Food filmed from above | Garlic bread with 5 ingredients |
| 💼 **Job hunting** | CVs, interviews and pay talks, on paper and screen | One weak line in CVs, fixed live |
| 🌧️ **Calm loops** | Relaxing visuals without a seam | Rain on glass, one perfect loop |

Yours missing? A pack is [one small text file, no code](CONTRIBUTING.md). New to faceless channels? Read the [short guide](docs/FACELESS_GUIDE.md): what may earn money, when to label AI, and free picture sources.

## What it will not do

- **Promise views.** It finds patterns. Nothing can make a video take off for certain.
- **Scrape, or go round a platform's rules.**
- **Post, comment or follow for you.**
- **Copy other people's videos.**

## Your data stays yours

Everything is in the folder `.hookdna` in your home folder. There is no HookDNA server and no tracking. Only the brain you choose sees what it needs to study or plan. Search results from YouTube are removed after 30 days, as YouTube asks. Using a YouTube key means you agree to the [YouTube Terms of Service](https://www.youtube.com/t/terms); see also the [Google Privacy Policy](https://policies.google.com/privacy).

## Questions

<details><summary><b>Nothing happens when I open start.bat</b></summary>

Most often Python is missing or its installation is broken. Install it from python.org with **Add python.exe to PATH** ticked, and open `start.bat` again. If you opened it from inside the zip, extract the zip first.
</details>
<details><summary><b>The page says HookDNA is not answering</b></summary>

The black window was closed. Open `HookDNA.exe` (or `sh start.sh`) again and reload. Nothing is lost.
</details>
<details><summary><b>Factors shows no result for a hook</b></summary>

It needs at least 5 posts with the hook and 5 without, each at least 3 days old. Before that it would only be a guess.
</details>
<details><summary><b>My channel is growing. Is the comparison still fair?</b></summary>

Yes. Each post is compared with about 12 others from around the same day on the same platform, not with your whole history. A hook you only took up lately gets no credit for views that came from growth.
</details>
<details><summary><b>My export file is refused</b></summary>

Set the platform's website to English and export again, using the steps in **Connect**. If it still fails, [open an issue](https://github.com/codeWithNitish01/HookDNA/issues/new/choose) and tell us the column names. Leave out your numbers and names.
</details>
<details><summary><b>How do I move to another device, or from the browser version to my computer?</b></summary>

Open **Connect** and press **Save a backup**. On the other device, press **I have a backup** on the first screen, or **Open a backup** in **Connect**. Your numbers, hooks, ideas and settings come along. Your keys do not, so paste those again.
</details>
<details><summary><b>How do I update?</b></summary>

Download the new `HookDNA.exe` and use it instead of the old one. Your data is kept in another folder, so it is still there. With git: `git pull`.
</details>
<details><summary><b>How do I remove it?</b></summary>

Delete `HookDNA.exe` (or the folder with the code), and `.hookdna` in your home folder if you also want your data gone.
</details>
<details><summary><b>Does it make the video?</b></summary>

No. It gives you the plan and a brief. Use any editor or AI video tool you like.
</details>

## For developers

Plain Python and plain JavaScript. No dependencies and no build step.

```sh
python -m unittest discover tests     # run the tests
python src/hookdna --demo             # start with made-up numbers
python src/hookdna run                # do the daily round once, for cron
python src/hookdna mcp                # serve Claude over standard input and output
```

The easiest first contribution is a channel pack: see [CONTRIBUTING.md](CONTRIBUTING.md).

## Also from this maker

**[Open Ultron](https://github.com/codeWithNitish01/OpenUltron)**: your own voice assistant for Windows and Android, free and open source.

---

If HookDNA helps your channel, a ⭐ helps other creators find it. MIT licence. The two fonts are under the SIL Open Font License (`src/hookdna/web/FONTS.txt`).
