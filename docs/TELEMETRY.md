# Reviewing a recording together

Open [Telemetry review](https://andrefp-co.github.io/flighttrace/telemetry.html). The Teton example opens at the first crossing of an illustrative 20° bank threshold. Select **Min** or **Max** on a trace to jump to the corresponding reading in view. This workspace reads completed recordings. It has no command link to equipment.

## Continue a project review

From the project overview, choose a replay sample and open it in Telemetry review. The selected channel and timestamp carry over with calculated current, bus voltage and recorded height. Choose **power_W** and **Add trace** for electrical power, calculated as current times bus voltage. Missing inputs leave a gap. **Return to replay** restores the original overview sample when the recording still matches.

The handoff uses a one-time reference in this browser tab. It expires after two minutes and checks the project fingerprint, selected row and calculated channel lengths before opening. The electrical replay has a distinct fingerprint that includes the added values. A plain project copy cannot open electrical replay notes.

## A two-person exercise

1. Save this as a UTF-8 file named `review.csv`. Give your teammate a copy through an approved channel. Preserve the exact bytes, including line endings.

   ```csv
   time_s,current_A,voltage_V,temperature_C
   0,0.9,5.01,21
   0.01,1.1,5.00,21
   0.02,3.2,4.73,21
   0.03,1.1,5.00,
   0.04,0.9,5.01,21
   ```

2. Both reviewers select **Open CSV**. Choose **current_A**, enter **2** under **Limit** and click **Find crossings**. Expect a rise at 0.020 seconds and a fall at 0.030 seconds. Select the first event to inspect the simultaneous 4.73 V reading. The example shows coincidence. Additional evidence would be needed to identify the cause.
3. Select **Private note** beside the cursor. This opens the local draft with that sample attached, even if you were viewing group chat. Write the observation and choose **Add note**. Click the timestamp to return to the same reading. Switching to another recording should prevent the jump.
4. For an optional shared session on a compatible network, select **Group chat**. The host chooses **Invite a guest** and shares the invitation privately. The other reviewer chooses **Join a host**, pastes the invitation and returns the reply code privately. The host completes pairing with that reply. Repeat with a new code for each additional guest.
5. Attach the sample to a new group message. Each reviewer can open it against a matching recording. End the session when finished. Notes are temporary. Record any approved decisions in your usual review system.

## What the plots represent

Time in the first column must increase strictly, in seconds. Use `t` or `time_s`. Supply numeric channels with unique headers and include units in their names. Leave missing values blank. The viewer reads up to 256 MiB, two million rows, 256 signal channels and ten million total cells including time. The first limit reached applies. Available memory can reduce those limits.

Each plot retains extreme values within each pixel column. Statistics use the underlying valid readings in the visible time window. Crossing checks operate on samples, count equality on the upper side and break across missing data and large timing gaps. The event list displays at most the first 100 crossings. A time link needs a matching input, a nonnegative time and a channel label of at most 96 characters. Local CSV links require Web Crypto and a file of at most 64 MiB.

## Who can see what

- Local notes are private to the tab. Group messages go to the host, who can read them and forwards them to connected guests. The group supports one host and four guests. New arrivals receive no earlier messages. Anyone can copy what they receive.
- A time link shares the recording's SHA-256 fingerprint, channel label and time. It can identify a known file. Recordings are opened independently on each device. The viewer does not send samples when you attach a time.
- Pairing uses a direct WebRTC data channel. Setup codes may contain network addresses. Exchange them over a trusted authenticated channel. Participant labels are unverified. There is no relay fallback for incompatible networks and no message delivery guarantee.
- The portable launcher keeps this panel in local mode. [Read the desktop restrictions](PORTABLE-PRIVACY.md). Use test data until your organization approves the deployment, endpoints and data handling. This workspace has no authorization for classified or controlled data.
