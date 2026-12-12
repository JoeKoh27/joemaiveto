# Maimai Song Pool Veto

A tournament operator desk for building a maimai song pool, running player picks and bans, and displaying the process in OBS. It includes configurable turn orders, countdown timers, an animated random-song roulette, and a results screen.

The portable Windows edition runs locally in a browser. Its runtime is included, so no Node.js installation, npm setup, ChatGPT account, or GPT Sites hosting is needed to use it.

## Download and start

1. Open the [latest release](https://github.com/JoeKoh27/joemaiveto/releases/latest).
2. Under **Assets**, download **Maimai-Veto-Windows-Portable.zip**.
3. Extract the **entire ZIP** to a writable folder, such as `C:\MaimaiVeto`.
4. Double-click **Maimai-Veto.exe**.
5. Keep the server window open while using the desk or OBS. Press **Ctrl+C** in that window to stop it.

The package is for **Windows 10/11 x64** on Intel/AMD PCs. Keep the executable and its `app`, `runtime`, and `data` folders together.

| Page | Address |
| --- | --- |
| Operator control panel | http://127.0.0.1:3939/ |
| OBS overlay | http://127.0.0.1:3939/overlay |

If the browser does not open automatically, open the control-panel address manually. Closing the browser does not stop the server.

**Download the named portable ZIP under Assets.** GitHub's automatically generated **Source code** downloads are repository snapshots, not the ready-to-run Windows package.

## Connect the overlay to OBS

1. Start the app.
2. In OBS, add a **Browser Source**.
3. Leave **Local file** unchecked.
4. Set the URL to `http://127.0.0.1:3939/overlay`.
5. Start with **Width: 1920** and **Height: 1080**.
6. Position and scale the source to fit the scene.

The operator desk's **Copy URL** button copies the overlay address. **Open Output** opens it in another browser tab for previewing.

Use the control panel for operating the veto and the overlay URL for your broadcast. Both connect to the same local server, so OBS does not need to share your browser's storage. Updates normally appear within about a second.

The default package serves only the PC running it. Run OBS and the app on the same computer.

## Set up a match

Open **Match Setup** and configure the broadcast details:

| Setting | Purpose |
| --- | --- |
| Event / Round | Tournament name and current bracket round |
| Player 1 / Player 2 | Names displayed on the desk and overlay |
| Tournament logo | Upload an image; square images work best |
| OBS overlay color theme | Purple, blue, cyan, red, orange, or dark |
| P1 / P2 bans | Number of bans for each player |
| P1 / P2 picks | Number of picks for each player |
| First ban / First pick | Which player starts each stage |
| No Ban | Skip the ban stage for the whole match |
| Action Timer | Enable separate ban and pick countdowns |

Bans happen before picks. Within each stage, turns alternate from the selected starting player until each player's configured actions are complete.

Changing the veto format or starting-player order resets the current veto. Configure the format and finish building the pool before starting the round.

The desk also has its own **Dark Mode / Light Mode** control. This changes the operator interface independently of the overlay theme.

## Build the song pool

Open **Edit Pool**. Each entry represents a specific chart, including its **STD/DX** type and difficulty.

### Search the catalog

1. Enter at least **two characters** from a song title or artist.
2. Find the chart with the required type and difficulty.
3. Click **+ Add**.

The search uses the [arcade-songs maimai catalog](https://arcade-songs.zetaraku.dev/maimai/). Already-added charts are marked in the search results.

### Add or edit entries manually

Use **Add Custom** to create an entry, or edit the existing pool rows. You can change the title, artist, level, difficulty, chart type, and roulette weight. Use the remove button on a row to delete it.

Close the editor with **Done** when the pool is ready. Pool changes save automatically.

### Import a YAML playlist

Click **Import YAML** in Edit Pool and select a `.yaml` or `.yml` playlist.

The importer reads list entries in this format:

```yaml
- "VERTeX|STD|MASTER"
- "Garakuta Doll Play|STD|MASTER"
```

Each entry contains:

```text
Song title|Chart type|Difficulty
```

Use `STD` or `DX` for the chart type and `BASIC`, `ADVANCED`, `EXPERT`, `MASTER`, or `Re:MASTER` for the difficulty. Titles must match the catalog; matching normalizes case and character width.

A successful YAML import **replaces the current pool and resets the veto**. The import message reports how many charts were added and how many entries could not be matched. Check the result before starting a round.

## Run picks and bans

1. Confirm the players, format, and song pool.
2. Click **Start Round** when both players are ready.
3. Follow the current-player and action prompt on the desk.
4. Click a song to select it.
5. Click **Confirm Ban** or **Confirm Pick** to commit the action.
6. Continue until the timeline shows the veto is complete.

Selecting a song alone does not commit an action. A chart that has already been picked or banned cannot be selected again.

| Control | Behaviour |
| --- | --- |
| No Ban during a ban turn | Record that the current player skips that one ban |
| Undo | Reverse the last completed action |
| Redo | Restore the most recently undone action |
| Reset / New Veto | Clear the current veto and roulette, keeping the pool and match settings |

The per-turn **No Ban** button is separate from the Match Setup **No Ban** switch: one skips a single turn, while the other removes the whole ban stage.

### Timers

When enabled, the current action's countdown starts when the round begins and restarts for the next action. Ban and pick durations can be configured separately between **5 and 600 seconds**.

The timer stops at zero. It does **not** automatically pick, ban, skip, or advance the turn; the operator decides what happens next.

## Roulette and results

After the configured picks and bans are complete:

- Click **Show Results on OBS** to display the selected charts and the remaining/banned lists.
- Click **Show Full Pool on OBS** to return to the pool view.
- Click **Random Song Roulette** to choose an additional chart from the charts that remain available.
- Use **Spin Roulette Again** to reroll if required.

The roulette has an approximately **2-second lead-in followed by a 10-second spin**. Previously picked and banned charts are excluded. A roulette result appears as **Random** alongside the chosen charts on the results screen.

### Roulette weights

In Edit Pool, **Roulette %** sets each chart's relative weight. The displayed **actual** percentage is recalculated across the charts still eligible after the veto.

For example, weights of `1`, `1`, and `2` give those three eligible charts chances of **25%**, **25%**, and **50%**. Equal positive weights give equal chances.

Set a chart's weight to `0` to give it no weight while other eligible charts have positive weights. If all eligible weights are zero, selection falls back to equal chances.

## Live catalog and snapshots

The app runs locally, while external song data and jacket images remain online.

| Feature | Data source |
| --- | --- |
| Catalog search and YAML matching | Live arcade-songs data, or the uploaded snapshot when selected |
| Download Snapshot | A fresh copy of the live chart catalog |
| Song jacket images | Original external image URLs |
| Match state and OBS synchronization | Local server on your PC |

The existing data endpoint is:

```text
https://dp4p6x0xfi5o9.cloudfront.net/maimai/data.json
```

When the live catalog cannot be reached, search and YAML matching can fall back to the bundled catalog. A fresh snapshot download requires the live service.

To prepare a snapshot:

1. Open **Edit Pool**.
2. Click **Download Snapshot** while the live service is available.
3. Keep the downloaded JSON file.
4. Click **Use Snapshot** and select that file whenever you want to use it for search and YAML matching.
5. Click **Use Live** to return to live requests.

An uploaded snapshot stays active in that browser until you switch back. A catalog snapshot contains chart data and image URLs; it does **not** download the jacket images for offline use.

## Saves, backups, and updates

The portable app saves the shared match to:

```text
data/match-state.json
```

This file is in the `data` folder beside **Maimai-Veto.exe**. It stores the pool, match settings, logo, veto progress, and roulette state.

- Back up the **data** folder.
- Stop the server before replacing a save or moving the app.
- To move to another PC, copy the entire extracted app folder.
- When updating, extract the new release into a separate folder and copy your existing **data** folder into it before launching.
- If migrating from the earlier Node-based local ZIP, copy its latest `data/match-state.json` into the portable package.

Operator light/dark mode and uploaded catalog snapshots are saved separately in the browser. Use the same browser and the same `127.0.0.1` URL/port to retain those preferences. Re-upload a snapshot after changing browsers or PCs.

## Troubleshooting

| Problem | What to check |
| --- | --- |
| Nothing opens | Extract the entire ZIP first, then run Maimai-Veto.exe from the extracted folder. Read any error in the server window. |
| Browser cannot connect | Keep the server window open and check the control-panel URL. |
| Port 3939 is already in use | Stop another running copy of the app, or choose a different port below. |
| OBS does not update | Check that the app is running, use the overlay URL with the correct port, and refresh the Browser Source. |
| Catalog results seem outdated | Check whether a snapshot is active; select Use Live to return to the live catalog. |
| Jacket images do not load | Check internet access to the external image service. Catalog snapshots do not include the image files. |
| Match state cannot be loaded | Stop the server and restore a valid backup of data/match-state.json. Keep a copy of the affected file before replacing it. |

To use a different port, open PowerShell in the extracted app folder:

```powershell
$env:PORT = '3940'
.\Maimai-Veto.exe
```

Then use `http://127.0.0.1:3940/` for the desk and `http://127.0.0.1:3940/overlay` in OBS.

## Source and build information

The portable release ZIP includes the matching local application source under `app/`, the launcher source under `launcher-source/`, and build instructions in `launcher-source/BUILD.txt`. Use those files when modifying or rebuilding the portable edition; the repository also retains the original hosted implementation.

The Windows build was cross-compiled on Linux. Application and launcher checks passed, but execution on an actual Windows system has not yet been verified.
