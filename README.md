# INFO 153A/253A Extra Credit Exam
## A task manager worth keeping

**Date:** Friday, December 4, 2026 (Week 14 lab)
**Duration:** 50 minutes in class; Canvas submission by 11:30 PM
**Points:** 10 bonus points, all or nothing
**AI Tools:** ENCOURAGED. Use ChatGPT, Claude, Gemini, Copilot, anything.

---

Build a task manager that a busy person would actually keep using.

You have built one before in this course. This one has to be far better. We are not giving you a feature list. A basic add, complete and delete app will not pass, and neither will a merely good one.

Picture the person using it. They do not work alone: some of what they track belongs to other people, and some of those people will never open this app. Their work repeats, slips and piles up. They live on the keyboard some days and on their phone on others. They have lost work to a browser tab before and do not forgive it.

Think about what that person needs that they would never think to ask for. Decide what matters most, and build that well.

**Everything you ship must work.** A feature that is present and broken counts against you, so a short list done properly beats a long list done badly.

You pass if your app clears a quality bar we set before the exam. The bar is high on purpose: this is extra credit, and most submissions are not expected to clear it. We will publish the bar and the checklist behind it after grading.

## The only fixed rules

- React, in this starter (`npm install`, `npm run dev`). No backend: the app runs entirely in the browser.
- Use only the packages already in `package.json`.
- It must build with `npm run build` and open at `/`.
- Create your repo from this template, push your work, and submit the repo URL on bCourses by 11:30 PM. If the repo is private, add `kayashaolu` as a collaborator and make sure the invite is sent before you submit.

---

## What I built: Daymark

A task manager for a busy person whose work depends on other people, repeats, slips, and moves between keyboard and phone.

**Never lose work**
- Every change saves to the browser right away. There is no save button.
- Open tabs stay in sync, so an old tab never overwrites a newer one.
- Undo (⌘Z / Ctrl+Z, or the Undo button on every message) for completing, deleting, snoozing, importing and bulk moves. Undo only reverses that one action, not edits you made after it.
- Deleted tasks go to Trash for 30 days before they are removed.
- One automatic copy is kept each day, for the last 7 days, and can be restored from Backup & restore.
- Export and import a JSON backup. Import asks whether to merge (newer copy wins) or replace.
- A half-typed quick-add task survives a refresh.
- If the browser refuses to save (storage full or private mode), a red banner says so and offers an export.

**Work that belongs to other people**
- Type `@Name` (or fill in "Who is doing it") to hand a task off. It shows up under **Waiting on**, grouped by person.
- Each hand-off gets a check-in date (by default the day before it is due), and it shows in **Today** when that date arrives.
- People who never open the app get a plain message: **Copy check-in** or **Email** (opens your mail app with the message filled in), for one task or everything that person owes you. Sending a check-in records the time and schedules the next one.

**Work that repeats, slips and piles up**
- Repeats: every day, every weekday, every week, every month (Jan 31 → Feb 28 → Mar 31). Finishing a late repeating task schedules the next date after today, so missed days do not pile up as copies.
- Overdue tasks sit at the top of Today, with **Move all to today**.
- Snooze with one key. A task pushed back two or more times after it was due shows "Pushed N×", and the details suggest shrinking it, handing it off, or deleting it.
- Views: Today, Upcoming (by day), All (Overdue / Today / Next 7 days / Later / No date), Waiting on, Completed (by day), Trash. Search covers every task.

**Keyboard and phone**
- Quick add understands `tomorrow`, `fri`, `next week`, `in 3 days`, `dec 12`, `12/15`, `!high`, `@Maya` and `every monday`. Each match appears as a chip before you press Enter, and clicking × on a chip keeps those words as plain text.
- Shortcuts: `N` add, `/` search, `J`/`K` move, `X` complete, `E` edit, `S` snooze to tomorrow, `W` snooze to next week, `T` due today, `P` priority, `C` copy, `Delete` trash, `1`–`6` views, `?` for the full list.
- On phones: a bottom tab bar, a floating add button, full-screen details, large tap targets, and 16px inputs so iOS does not zoom.

Code: `src/lib` holds the dates, quick-add parser, storage and undo logic, and `src/components` holds the UI.
