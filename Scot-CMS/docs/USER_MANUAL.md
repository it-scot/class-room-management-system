# SCOT Facility Management System — Complete User Manual & System Guide

**Portal URL:** https://class-room-management-system.vercel.app  
**Organization:** SCOT Campus (`@scot.lk` Staff & Administrators)  
**Document Type:** End-User Manual, Feature Guide & Administrator Reference  

---

## Table of Contents

1. [System Overview & Quick Reference](#1-system-overview--quick-reference)
2. [Getting Started — Sign-In & Navigation](#2-getting-started--sign-in--navigation)
3. [Dashboard Overview](#3-dashboard-overview)
4. [Full Calendar View](#4-full-calendar-view)
5. [Gantt Chart View & Daily PDF Schedule Export](#5-gantt-chart-view--daily-pdf-schedule-export)
6. [How to Book a Room (4-Step Wizard)](#6-how-to-book-a-room-4-step-wizard)
7. [How to Book Equipment (3-Step Smart Wizard)](#7-how-to-book-equipment-3-step-smart-wizard)
8. [Managing & Cancelling Your Reservations (My Bookings)](#8-managing--cancelling-your-reservations-my-bookings)
9. [Administrator Panel Guide](#9-administrator-panel-guide)
10. [How Automated Emails, Calendar Invites & Alerts Work](#10-how-automated-emails-calendar-invites--alerts-work)
11. [Frequently Asked Questions (FAQ) & Troubleshooting](#11-frequently-asked-questions-faq--troubleshooting)

---

## 1. System Overview & Quick Reference

The **SCOT Facility Management System (SCOT FMS)** is a unified campus web portal for reserving classrooms, laboratories, meeting spaces, and portable facility equipment in real time. It prevents double bookings, automatically syncs room built-in facilities with the equipment catalog, sends Google/Outlook `.ics` calendar invitations, alerts campus operations staff, and tracks preparation SLA performance.

### Key Rules at a Glance

| Policy Area | Rule |
|---|---|
| **Account Access** | Restricted exclusively to verified `@scot.lk` Google Workspace accounts |
| **Room Booking Window** | Today or any future date (past dates are blocked); same-day bookings require at least a **1-hour advance buffer** from the current time |
| **Room Overlap Prevention** | Automatic concurrency lock prevents two active bookings in the same room during overlapping times |
| **No Equipment in Room Notes** | Equipment must **never** be requested in the Book Room *Special Requirement* box — always use the **Book Equipment** tab |
| **Equipment Booking Window** | Must be booked at least **3 days in advance** |
| **Room-Checked Equipment** | **Monitor, Projector, Extension Cord** *(highlighted in Amber)* — checks room schedules, time-slot overlaps, built-in classroom tags, and suggests available equipped rooms |
| **Portable Equipment** | **Camera (Qty 2), Tripod (Qty 2), PA / Sound System (Qty 1), Portable Whiteboard (Qty 1), Chromecast, Wireless Mic, HDMI Cable** *(highlighted in Teal)* — no room/time overlap interference; assign directly to your booked room allocation within daily stock limits |
| **Generator Booking** | Simplified Building 1 backup power flow (Qty 1/day, no department required) |
| **Booking Status** | New bookings are auto-approved immediately unless rejected by an Admin or cancelled by the owner |

### Campus Buildings, Rooms & Default Built-In Equipment

| Building | Room / Lab | Type & Capacity | Built-In Equipment (Live Admin-Editable) |
|---|---|---|---|
| **Building 1 (Main)** | Board Room | Expandable: 10 (Max 12) | Monitor 1 with HDMI, Projector 1, Chromecast, Extension Cord |
| **Building 1 (Main)** | E&E Lab | Non-Expandable: Max 40 | Monitor 1 with HDMI, Projector 2, Chromecast, Extension Cord |
| **Building 1 (Main)** | Admission Office | Non-Expandable: Max 12 | Standard seating space (No built-in AV) |
| **Building 1 (Main)** | Classroom 101 | Non-Expandable: Max 24 | Monitor 1 with HDMI, Projector 1, Extension Cord |
| **Building 1 (Main)** | Classroom 102 | Non-Expandable: Max 24 | Monitor 1 with HDMI, Projector 1, Extension Cord |
| **Building 1 (Main)** | Classroom 103 | Non-Expandable: Max 24 | Monitor 1 with HDMI, Projector 1, Extension Cord |
| **Building 1 (Main)** | Computer Lab | Expandable: 20 (Max 24) | Monitor 1 with HDMI, Projector 1, Extension Cord |
| **Building 1 (Main)** | Admin Room | Non-Expandable: Max 1 | Extension Cord |
| **Building 1 (Main)** | ME Lab | Expandable: 20 (Max 24) | Monitor 1 with HDMI, Projector 1, Chromecast, Extension Cord |
| **Building 2 (New)** | Library | Expandable: 24 (Max 32) | Extension Cord |
| **Building 2 (New)** | Classroom 101 | Non-Expandable: Max 24 | Monitor 1 with HDMI, Projector 1, Extension Cord |
| **Building 2 (New)** | Classroom 102 | Non-Expandable: Max 24 | Monitor 1 with HDMI, Projector 1, Extension Cord |
| **Building 2 (New)** | Classroom 201 | Non-Expandable: Max 24 | Monitor 1 with HDMI, Projector 1, Extension Cord |
| **Building 2 (New)** | Classroom 202 | Non-Expandable: Max 24 | Monitor 1 with HDMI, Projector 1, Extension Cord |
| **Building 2 (New)** | Classroom 301 | Non-Expandable: Max 24 | Monitor 1 with HDMI, Projector 1, Extension Cord |

---

## 2. Getting Started — Sign-In & Navigation

### Step 1: Sign In with Your `@scot.lk` Google Account

1. Open **https://class-room-management-system.vercel.app** in Chrome, Edge, Safari, or any modern browser.
2. Click **Continue with Google**.
3. Select your official **`@scot.lk`** Google Workspace account. *(Personal `@gmail.com` or external accounts are automatically rejected for campus security.)*

![Login Screen](./screenshots/01-login.png)

### Step 2: Branded Welcome Loading Screen

Upon signing in, you will see the animated **SCOT Facility Management System** welcome splash screen while your live campus schedules, room tags, and equipment stock load in real time.

![Welcome Loading Screen](./screenshots/02-welcome-splash.png)

### Navigation Bar Overview

Once signed in, the top navigation bar gives 1-click access to every section (on mobile phones and tablets, tap the top-right **☰ Menu** button):

- **Dashboard** — Personal booking stats, mini monthly calendar, Today's Bookings feed, and daily Gantt preview
- **Calendar** — Full-screen interactive monthly/weekly/daily/agenda calendar with Sri Lankan Mercantile & Poya holidays
- **Gantt Chart** — Visual 08:00–18:00 timeline grouped by building with 1-click **Download PDF**
- **Book Room** — 4-step classroom & lab reservation wizard
- **Book Equipment** — 3-step smart hardware reservation wizard + All Equipment Bookings list
- **My Bookings** — View and cancel your room and equipment reservations
- **Admin Panel** *(visible to Administrators only)* — Manage all bookings, equipment inventory, room tags, reports, and Staff SLA KPIs
- **Sign Out** *(top-right exit icon)* — Securely ends your session

---

## 3. Dashboard Overview

The **Dashboard** is your home screen showing everything happening on campus today alongside your personal booking counts.

![Main Dashboard](./screenshots/03-dashboard.png)

### What You Can Do on the Dashboard

1. **Quick Stat Cards (Top Row)** — Live counts of **My Bookings**, **My Pending**, **My Approved**, and **My Today** (updated automatically via real-time cloud sync).
2. **Quick Book Button** — Click **Book a Room** at the top right to jump straight into the room reservation wizard.
3. **Booking Calendar (Left Panel)** — Color-coded classroom reservations by room. Switch between **Month**, **Week**, **Day**, and **Agenda** views.
   - Click any colored booking block to open the **Booking Details** modal (Room, Building, Date, Time, Booked By, Book For, Supervisor, Department, Seats, Reason, Special Requirement).
   - Click any current or future date cell to open the **Day View Modal** showing all bookings and open slots for that day.
4. **Today's Bookings (Right Panel)** — Chronological list of all active sessions scheduled across campus today. Click any card for full details.
5. **Daily Classroom Schedule Preview (Bottom)** — Interactive hourly Gantt chart for the selected date with date switcher and **Download PDF** button.

---

## 4. Full Calendar View

Open the **Calendar** tab for a spacious, full-screen view of the entire campus room schedule.

![Full Calendar View](./screenshots/04-calendar.png)

### Key Features

- **4 View Modes:** Switch seamlessly between **Month**, **Week**, **Day**, and **Agenda** views.
- **Sri Lankan Holidays Built In:** Official Sri Lankan Mercantile Holidays and Full Moon Poya Days (2024–2027) appear automatically in rose-pink banners (`🎉 Holiday Name`) so you never accidentally schedule sessions on a public holiday.
- **Past-Date Protection:** Dates before today are dimmed and cannot be clicked for booking.
- **Inspect Any Booking or Day:** Click any booking block to inspect full details, or click any day cell to view that day's summary modal.

---

## 5. Gantt Chart View & Daily PDF Schedule Export

Open the **Gantt Chart** tab to see every classroom side-by-side across the **08:00 – 18:00** teaching day, grouped cleanly into **Building 1** and **Building 2**.

![Gantt Chart View](./screenshots/05-gantt-chart.png)

### How to Use the Gantt Chart

1. **Change Date:** Use the **`<`** / **`>`** arrows, pick a specific date from the date selector, or click **Today** to snap back to today's schedule.
2. **Scroll Across Classrooms:** Scroll horizontally to inspect every room in Building 1 (Main) and Building 2 (New).
3. **Inspect Session Details:** Click any colored time block to pop open the complete reservation card (including lecturer/recipient emails, seat count, department, and special requirements).
4. **Download Daily Schedule PDF:** Click **Download PDF** to generate and save a print-ready landscape PDF (`SCOT_Classroom_Schedule_YYYY-MM-DD.pdf`) summarizing all bookings for that date.

---

## 6. How to Book a Room (4-Step Wizard)

Navigate to **Book Room** to reserve one or multiple classrooms/labs in 4 guided steps.

### Step 1: Select Building

Choose either **Building 1 (Main)** (9 rooms/labs) or **Building 2 (New)** (6 rooms including the Library), then click **Continue →**.

![Book Room Step 1 - Select Building](./screenshots/06-book-room-step1-building.png)

### Step 2: Select One or Multiple Rooms

Each room card displays:
- **Capacity & Room Type Badge:** Either **Expandable** *(e.g. `Expandable · 10 (Max 12)`)* or **Non-Expandable** *(e.g. `Non-Expandable · Max 24`)*.
- **Live Built-In Equipment Tags:** Real-time hardware chips (`Monitor 1 with HDMI`, `Projector 1`, `Projector 2`, `Chromecast`, `Extension Cord`, plus any custom tags added by Admins). These tags stay live-synced with the **Book Equipment** portal.

Click one or **multiple rooms** to select them, then click **Continue →**.

![Book Room Step 2 - Select Rooms](./screenshots/07-book-room-step2-rooms.png)

### Step 3: Enter Booking Details

Fill in the reservation details carefully:

![Book Room Step 3 - Booking Details](./screenshots/08-book-room-step3-details.png)

- **Included Room Facilities & Specifications Panel (Top):** Confirms all built-in hardware already inside your selected room(s) so you know what you don't need to request separately.
- **Date (`*`):** Pick today or any future date. Past dates are disabled.
- **Start Time & End Time (`*`):**
  - Available in 30-minute intervals (`07:00` – `20:30`).
  - **1-Hour Same-Day Buffer:** If booking for today, only start times at least **1 hour ahead of the current time** are selectable.
  - End Time automatically filters to show only times after your chosen Start Time.
- **Number of Seats (`*` — Expandable Rooms Only):**
  - Automatically appears **only** when booking an Expandable room (Board Room, Computer Lab, ME Lab, Library).
  - Entering a number higher than the room's Max Capacity displays a red alert and blocks proceeding.
  - Non-Expandable rooms automatically assign their standard fixed seating capacity without asking.
- **Reason for Booking (`*`):** Choose from *Class Conduction*, *Lecture Conduction*, *Exam Conduction*, *Clearance*, or *Other* (which opens a custom reason text box).
- **Special Requirement (Optional) — Important Red Warning:**
  > ⚠️ **No equipment requests in this field.** If you need additional equipment (Projector, Extension Cord, Monitor, Camera, etc.), please click the **Book Equipment** link inside the red box. Use this field *only* for room setup notes such as seating layout, extra chairs, or early room opening.
- **Select Department (`*`):** Choose from all 14 campus departments.
- **Book For (`@scot.lk` emails) (`*`):** Type one or more `@scot.lk` staff email addresses and click **Add**, or click **`+ Add Myself`** for 1-click entry. All listed recipients receive the Google/Outlook calendar invitation.
- **Supervisor Email (`*`):** Select the approving/notified campus supervisor from the dropdown.

Click **Review →** to continue.

### Step 4: Review & Confirm

Verify all booking details and the **Calendar Invitation Recipients** list, then click **🚀 Confirm Booking**.

![Book Room Step 4 - Review and Confirm](./screenshots/09-book-room-step4-review.png)

### How Room Conflict Protection & Confirmation Work Behind the Scenes

1. **Double-Booking Prevention:** When you click Confirm, the system checks every selected room against Firestore in real time AND acquires a concurrency room lock (`room_locks`) so two users clicking at the exact same second can never double-book the same room.
2. **Automatic Rollback on Conflict:** If a slot was just claimed moments before you submitted, all partial entries are rolled back cleanly and you are returned to Step 3 with a clear overlap message.
3. **Instant Notifications:** On success, the booking is immediately **Approved**, a `.ics` calendar invitation email is sent to all **Book For** emails + your **Supervisor**, an operations alert is emailed to campus support (`dayananda@scot.lk`), and a high-priority notification wakes the supporting staff mobile app.

---

## 7. How to Book Equipment (3-Step Smart Wizard)

Navigate to **Book Equipment** to reserve campus hardware. The top header lets you switch between **`+ New Booking`** and **`All Equipment Bookings`** (regular staff see their own bookings; Admins see all staff bookings).

### Step 1: Select Date & Hardware Items

![Book Equipment Step 1 - Select Date and Equipment](./screenshots/10-book-equipment-step0-catalog.png)

1. **Pick Your Booking Date First (Required):**
   - Equipment must be reserved at least **3 days in advance** (click the **Earliest** button for 1-click selection of the earliest valid date).
   - Choosing the date immediately updates live stock badges on every card (`4 available`, `1/2 left`, or `0/1 left · Fully Booked`).
2. **Understand the Two Color-Coded Equipment Categories:**

| Color Tier | Equipment Items | How the System Handles Them |
|---|---|---|
| 🟠 **Amber — Room-Checked Equipment** | **Monitor**, **Projector**, **Extension Cord** | Enforces **room-schedule overlap checks**, **time-slot overlap checks**, **built-in room tag checks**, and **Available Equipped Rooms suggestions**. Non-overlapping time slots on the same day are allowed! |
| 🟢 **Teal — Portable / Direct Booking** | **Camera (Qty 2)**, **Tripod (Qty 2)**, **PA / Sound System (Qty 1)**, **Portable Whiteboard (Qty 1)**, **Chromecast**, **Wireless Microphone**, **HDMI / VGA Cable Kit**, Custom Room Tags | **Zero room or time-overlap interference.** Can be assigned directly to your own booked room allocation via 1-click. Enforces **daily total stock quantity** only. |
| ⚡ **Generator-Only Simplified Mode** | **Generator (Qty 1)** | Automatically activates a streamlined **Building 1** backup power form (no department field required). |

3. **Connected Book Room Tags (`In X rooms` Pill):**
   - Every equipment item that is built into campus classrooms shows a live sky-blue badge (e.g., **`In 12 rooms`**, **`In 14 rooms`**) synced directly with the **Book Room** screen and Admin Panel's **Room Equipment Tags**.
   - Any custom equipment tag an Admin adds to a room (e.g., `Conference Speaker`) automatically appears in the Book Equipment catalog too!
4. **Select Items & Quantities:** Click cards to select them, adjust quantities using `-` / `+` where multiple units are available, and click **Continue →**.

---

### How Smart Equipment Decision Logic Works (Step 2)

```mermaid
flowchart TD
    A["Step 1: Select Date (>= 3 days) & Equipment"] --> B{"Which Equipment Type?"}
    B -->|"Generator Only"| G["Simplified Building 1 Form<br/>(Time, Location = Building 1, Reason, Recipients)"]
    B -->|"Portable Only<br/>(Camera, Tripod, Sound System, Whiteboard...)"| P["No Overlap Interference!<br/>Shows Your Booked Rooms Summary<br/>1-Click 'Assign to This Room'<br/>(Daily Stock Qty Checked Only)"]
    B -->|"Monitor / Projector / Extension Cord<br/>(Amber Room-Checked)"| R1["Step 2 Form Order:<br/>1. Select Venue / Location<br/>2. Select Start Time & End Time<br/>(Date already set in Step 1)"]
    R1 --> R2{"Another user booked<br/>this room at this time?"}
    R2 -->|"Yes (Other User)"| RBlock["Hard-Block Conflict Popup<br/>Must Change Location or Time"]
    R2 -->|"No (Free or Own Room)"| R3{"Equipment time-slot<br/>overlap?"}
    R3 -->|"Yes"| REq["Red Overlap Banner<br/>Edit Time Slot / Location"]
    R3 -->|"No"| R4{"Does chosen room<br/>lack this built-in item?"}
    R4 -->|"Yes & Equipped Rooms Exist"| RSug["Opens Available Equipped Rooms Panel & Popup<br/>• 1-Click 'Book This Room' (switches to Book Room)<br/>• OR Enter Compulsory Reason -> Emails Supervisor in Chain"]
    R4 -->|"No — Room Already Has It"| RDup["Duplicate Equipment Popup<br/>Explain why extra unit is needed OR Remove item"]
```

---

### Scenario A: Booking Room-Checked Equipment (Monitor, Projector, Extension Cord)

On Step 2, the form follows a clean, logical sequence:
1. **Booking Date Summary Bar** — Displays the date you already selected in Step 1 (with a **Change Date** button if needed — no duplicate date input).
2. **Venue / Location (`*`)** — Select a campus classroom or **Other (Specify location)**. Choosing a classroom immediately displays its **Built-In Equipment** chips.
3. **Start Time & End Time (`*`)** — **Only after you select both Start Time and End Time**, the system runs its overlap and room-availability checks and opens the appropriate panel directly below the time selectors:

#### A1. Available Equipped Rooms Popup & Inline Panel
If your chosen venue (for example, `Building 2 - Library`) does **not** have a built-in Projector while other classrooms *do* have Projectors and open slots on that date:
- The **"Rooms With This Equipment Are Available!"** popup opens automatically (and remains accessible in the green inline panel below Start/End Time).
- Rooms that are **free during your exact requested time slot** are highlighted first with a green **`✓ Free 09:00–11:00`** badge alongside all open time frames for that day.
- **Recommended Action:** Click **Book This Room →** to jump straight to the **Book Room** screen with Building, Room, Date, Start Time, and End Time already pre-filled!
- **Override Action (Compulsory Reason + Supervisor Email Chain):** If you genuinely must hold your session in the non-equipped venue, type your justification reason (minimum 3 characters) and click **Proceed Anyway & Notify Supervisor**. Upon submission, your Supervisor automatically receives a **threaded reply email in the same booking email chain** listing your booking, your stated reason, and a complete table of the available equipped rooms & open time slots.

![Available Equipped Rooms Popup Modal](./screenshots/11-book-equipment-equipped-rooms-popup.png)

![Book Equipment Step 1 Inline Panel Below Time](./screenshots/12-book-equipment-step1-details-panel.png)

#### A2. Other Smart Protections for Room-Checked Items
- **Room Already Booked by Another User:** Hard-blocks the booking with a popup showing who booked the room and their time slot, with **Select Another Location** and **Change Time Slot** buttons. *(Note: If **you** are the owner of that room booking, the system allows you to proceed so you can request equipment for your own session!)*
- **Classroom Already Has Built-In Equipment:** If you pick a room that already includes that item (e.g., requesting a Projector for `Classroom 101`, which has `Projector 1`), a warning popup asks you to either **Remove** the duplicate item or enter a reason explaining why an extra unit is required.
- **Time-Slot Stock Overlap:** Prevents exceeding available stock or double-booking the same venue during overlapping time slots, while allowing non-overlapping time slots on the same day.

---

### Scenario B: Booking Portable Equipment (Camera, Tripod, PA / Sound System, Portable Whiteboard)

When you select **only portable items** (no Monitor, Projector, or Extension Cord):
- **Zero overlap or room-conflict popups** interfere with your booking.
- Right at the top of Step 2, the teal **"Assign to Your Booked Room Allocation"** panel displays a summary of all your upcoming room bookings (highlighting bookings that match your selected date with a green **`Matches Selected Date`** badge).
- Click **Assign to This Room** on any valid room card to **auto-fill** the Venue/Location, Start Time, End Time, Department, Reason, Book For emails, and Supervisor Email in 1 click!
- You can also click **Clear Room Link** or manually choose any venue/custom location.
- The system enforces **only the daily total stock quantity** (e.g., max 2 Cameras/Tripods per day, max 1 Sound System per day, max 1 Portable Whiteboard per day).

![Portable Equipment - Assign to Your Booked Room Allocation](./screenshots/13-book-equipment-portable-room-assign.png)

### Step 3: Review & Confirm

Click **Review →** to verify all equipment items, quantities, assigned room allocation (if linked), supervisor notice preview (if applicable), and recipient emails, then click **🚀 Confirm Equipment Booking**.

---

## 8. Managing & Cancelling Your Reservations (My Bookings)

Open **My Bookings** to view and manage all reservations you have created.

![My Bookings Screen](./screenshots/14-my-bookings.png)

### How to Use My Bookings

1. **Switch Tabs:** Toggle between **Room Bookings** and **Equipment Bookings**.
2. **Track Status:** Summary cards show your **Active**, **Pending**, and **Approved** counts. Each booking card shows room/items, status badge, building/location, date, time, recipients, reason, and special requirements.
3. **Cancel a Booking Safely:**
   - Click the red **Cancel** button on any active (`Approved` or `Pending`) reservation.
   - A centered confirmation popup displays the exact booking summary (Room/Items, Location, Date, Time) so you never cancel the wrong session by mistake.
   - Click **Yes, Cancel Booking** to confirm (or **Keep Booking** to dismiss).
   - Cancelling immediately frees the room slot or equipment stock for other staff and sends a cancellation email notification to all recipients and campus operations staff.

![My Bookings Cancel Confirmation Dialog](./screenshots/15-my-bookings-cancel-dialog.png)

---

## 9. Administrator Panel Guide

Authorized campus administrators access the **Admin Panel** via the top navigation bar (when signed in with an Admin `@scot.lk` Google account) or directly at **`/admin`**.

### Overview Banner & 5 Management Tabs

At the top of the Admin Panel, 5 live metric cards summarize **Active Room Bookings**, **Equipment Requests**, **Equipment Catalog Types**, **Classrooms & Tags**, and **Staff SLA Score**.

---

### Tabs 1 & 2: Room Bookings & Equipment Bookings Management

![Admin Panel - Bookings Management](./screenshots/16-admin-bookings.png)

- **Search & Filter:** Filter bookings by keyword (room, staff name, email, department, reason), Building (`All`, `Building 1`, `Building 2`), Status (`All`, `Pending`, `Approved`, `Rejected`, `Cancelled`), or Date Range.
- **Approve / Reject with Reason:** Approve pending bookings or Reject any booking (opening a modal to record a mandatory rejection reason that is emailed automatically to the requester).
- **Export Reports:**
  - **Download Room Excel (`.xlsx`)** & **Download CSV** — Full spreadsheet export filtered by your chosen date range.
  - **Download Equipment Excel (`.xlsx`)** — Two-sheet workbook containing *Equipment Bookings* + *Summary* analytics.

---

### Tab 3: Manage Equipment Inventory Catalog

![Admin Panel - Equipment Inventory Catalog](./screenshots/17-admin-equipment-catalog.png)

- **Add New Equipment:** Click **+ Add New Equipment** to add any new campus item (Name, Category, Stock Quantity, Description, Tags). It immediately appears on the **Book Equipment** screen.
- **Live Stock Adjustment:** Use the **`-`** / **`+`** buttons on any equipment card to update available inventory in real time, or click the edit icon to modify name/category/description/tags.
- **Remove Item:** Soft-deletes items safely via a confirmation dialog without breaking historical booking records.

---

### Tab 4: Classroom Equipment Tags & Facilities

![Admin Panel - Classroom Equipment Tags](./screenshots/18-admin-room-tags.png)

- **Filter by Building:** View **All Buildings**, **Building 1**, or **Building 2**.
- **Edit Any Classroom's Built-In Hardware & Capacity:** Click **Edit Tags** on any room card to:
  - Toggle **Monitor** *(Room-Checked)*, **Projector** *(Room-Checked)*, **Chromecast**, and **Extension Cord** *(Room-Checked)* and customize labels (e.g., `Projector 2`, `Monitor 1 with HDMI`).
  - **Connect Book Equipment Catalog Items (1-Click):** Click any catalog item pill inside the modal to link it directly as a tag on that room.
  - **Add/Remove Custom Tags:** Add custom room facilities (e.g., `Conference Speaker`, `Smart Board`).
  - **Update Capacity:** Set Base Seats, Max Seats, and toggle **Expandable** seating.
  - **Reset to Defaults:** Restore any customized room back to factory campus defaults in 1 click.
- **Instant Live Sync:** Changes immediately propagate to **Book Room** cards, **Book Equipment** availability/overlap logic, and `In X rooms` badges across all user sessions.

---

### Tab 5: Supporting Staff KPI & Operations Analysis

![Admin Panel - Staff KPI and SLA Reports](./screenshots/19-admin-staff-kpi.png)

- **Date Presets & Custom Range:** Inspect **Today**, **Yesterday**, **Last 7 Days**, **This Month**, **All Time**, or pick custom `From` / `To` dates.
- **Category Filters:** Filter by **All Tasks**, **Classrooms**, **Equipment**, or **Pending / Overdue**.
- **Real-Time SLA Metrics:**
  - **Overall SLA Grade (`A` – `F` & `%`)**
  - **Mark-as-Read Rate & Avg Lead Time** *(tracked automatically when supporting staff scroll past bookings on the mobile app)*
  - **Key & Issue Done Rate** *(tracked when staff confirm Room Ready / Key Handed Over or Equipment Issued)*
  - **Read → Done Turnaround Speed**
  - **Overdue Warnings Count**
- **Export Full KPI Report (PDF):** Click **Export Full KPI Report (PDF)** to download an executive-ready PDF with SLA scorecards, room & equipment tables, mark-as-read times, key handover times, and overdue flags.

---

## 10. How Automated Emails, Calendar Invites & Alerts Work

| Event / Action | Who Receives Email / Notification | What Is Included |
|---|---|---|
| **New Room Booking Confirmed** | **Book For** emails + **Supervisor** (Calendar Invite) + `dayananda@scot.lk` (Operations Alert) + Staff Mobile Push | `.ics` calendar file, room, building, date/time, seats, department, reason, special note |
| **Room Booking Cancelled / Rejected** | **Book For** emails + **Supervisor** + `dayananda@scot.lk` + Staff Mobile Push | Updated status (`Cancelled` / `Rejected`) + cancellation or admin rejection reason |
| **New Equipment Booking Confirmed** | Creator + **Book For** + **Supervisor** (Calendar Invite) + Operations & IT Equipment Team (`dayananda`, `ishan.madhuranga`, `disitha`, `menura`, `krishan`) + Staff Mobile Push | `.ics` calendar file, hardware list & quantities, location, assigned room allocation (if linked), date/time, reason |
| **Equipment Booked While Equipped Rooms Were Available** | **Supervisor** *(To)* + Creator & Book For *(CC)* — **Threaded in the same email chain** (`In-Reply-To` / `References`) | User's stated override reason + formatted table of all available equipped classrooms, built-in equipment, and open time slots |
| **Day-Before 13:00 PM Equipment Reminder** | `ishan.madhuranga@scot.lk`, `disitha@scot.lk` (Automated daily cron at 13:00 Sri Lanka Time) | Full table of all equipment reservations scheduled for tomorrow |
| **Room Ready & Key Handed Over** *(from Staff Mobile App)* | `ishan.madhuranga@scot.lk`, `disitha@scot.lk`, `menura@scot.lk`, `krishan@scot.lk` | Room, staff name, confirmation timestamp |
| **Equipment Issued** *(from Staff Mobile App)* | `ishan.madhuranga@scot.lk`, `disitha@scot.lk` | Items issued, location, handover timestamp |
| **Overdue Preparation Warning** *(Automated 5-min server cron)* | `ishan.madhuranga@scot.lk`, `disitha@scot.lk` + High-Priority Mobile Push | Fires automatically if a room/equipment task passes its start time without being marked Done/Issued (even if staff phones are locked) |

---

## 11. Frequently Asked Questions (FAQ) & Troubleshooting

**Q1: Why can't I sign in with my personal Gmail account?**  
Access is restricted strictly to official `@scot.lk` Google Workspace accounts. Sign out of personal Google profiles or pick your `@scot.lk` email in the Google account chooser.

**Q2: Why are morning times missing when I try to book a room for today?**  
Same-day room bookings enforce a **1-hour preparation buffer** from the current time so supporting staff have time to unlock and prepare the classroom.

**Q3: Why can't I select tomorrow's date on the Book Equipment page?**  
Equipment bookings require at least **3 days advance notice** so the IT/Facilities team can prepare, test, and stage hardware. Click the **Earliest** button next to the date box to jump to the first eligible date.

**Q4: Why didn't I see a "Number of Seats" box when booking Classroom 101?**  
Classroom 101 is a **Non-Expandable** room with a fixed capacity of 24 seats, so the system assigns 24 seats automatically. The **Number of Seats** input only appears for **Expandable** rooms (Board Room, Computer Lab, ME Lab, Library).

**Q5: Why did a popup appear saying "Rooms With This Equipment Are Available!"?**  
You requested a **Monitor**, **Projector**, or **Extension Cord** for a room that does not have it built in, while other classrooms on campus already have that equipment built in and are open on that date. Click **Book This Room →** to book an equipped room directly, or enter a mandatory justification reason (which automatically notifies your Supervisor in the booking email chain).

**Q6: I already booked Classroom 102 and want to add a PA / Sound System or Camera & Tripod to my session. Will it block me?**  
No! Portable items (**Camera, Tripod, PA / Sound System, Portable Whiteboard, Wireless Mic, HDMI Cable, Chromecast**) have **zero room or time-overlap interference**. On Step 2 of Book Equipment, simply click **Assign to This Room** inside the teal **Assign to Your Booked Room Allocation** panel.

**Q7: What if I already booked Library and still need a Projector for my own session?**  
Your own room booking will **never** hard-block you. Select `Building 2 - Library` and your session time; you will see the Available Equipped Rooms panel, where you can either switch to an equipped classroom or provide your compulsory reason to notify your supervisor and complete the booking.

**Q8: Where do I request extra equipment for a classroom booking?**  
Never type equipment requests inside the Book Room *Special Requirement* box. Always submit hardware requests through the **Book Equipment** tab so stock availability, equipment team alerts, and day-before reminders work automatically.

---

*© SCOT Facility Management System — User Manual & Operational Documentation*
