// src/data/defaultDocHtml.js
// Rich, attractive, user-friendly default HTML content for /doc and /doc/edit
// plus the built-in HD screenshot gallery for 1-click insertion in the editor.

export const DEFAULT_DOC_TITLE = 'SCOT Facility Management System — Interactive User Guide';

export const DOC_IMAGE_GALLERY = [
  { src: '/docs-images/01-login.png', label: '01 · Google @scot.lk Sign-In', group: 'Getting Started' },
  { src: '/docs-images/02-welcome-splash.png', label: '02 · Branded Welcome Screen', group: 'Getting Started' },
  { src: '/docs-images/03-dashboard.png', label: '03 · Main Dashboard & Stats', group: 'Dashboard & Views' },
  { src: '/docs-images/04-calendar.png', label: '04 · Full Screen Calendar & Holidays', group: 'Dashboard & Views' },
  { src: '/docs-images/05-gantt-chart.png', label: '05 · Daily Gantt Chart & PDF Export', group: 'Dashboard & Views' },
  { src: '/docs-images/06-book-room-step1-building.png', label: '06 · Book Room — Step 1: Select Building', group: 'Book Room' },
  { src: '/docs-images/07-book-room-step2-rooms.png', label: '07 · Book Room — Step 2: Rooms & Live Tags', group: 'Book Room' },
  { src: '/docs-images/08-book-room-step3-details.png', label: '08 · Book Room — Step 3: Details & Red Warning', group: 'Book Room' },
  { src: '/docs-images/09-book-room-step4-review.png', label: '09 · Book Room — Step 4: Review & Confirm', group: 'Book Room' },
  { src: '/docs-images/10-book-eq-step0-catalog.png', label: '10 · Book Equipment — Color-Coded Catalog', group: 'Book Equipment' },
  { src: '/docs-images/11-book-eq-equipped-popup.png', label: '11 · Available Equipped Rooms Popup', group: 'Book Equipment' },
  { src: '/docs-images/12-book-eq-step1-panel.png', label: '12 · Step 2: Location -> Time -> Panel Flow', group: 'Book Equipment' },
  { src: '/docs-images/13-book-eq-portable-assign.png', label: '13 · Portable Gear — Assign to Booked Room', group: 'Book Equipment' },
  { src: '/docs-images/14-my-bookings.png', label: '14 · My Bookings (Rooms & Equipment)', group: 'My Bookings' },
  { src: '/docs-images/15-my-bookings-cancel.png', label: '15 · Safe Cancel Confirmation Popup', group: 'My Bookings' },
  { src: '/docs-images/16-admin-bookings.png', label: '16 · Admin Panel — Bookings & Excel Export', group: 'Admin Panel' },
  { src: '/docs-images/17-admin-catalog.png', label: '17 · Admin Panel — Equipment Catalog CRUD', group: 'Admin Panel' },
  { src: '/docs-images/18-admin-room-tags.png', label: '18 · Admin Panel — Classroom Equipment Tags', group: 'Admin Panel' },
  { src: '/docs-images/19-admin-kpi.png', label: '19 · Admin Panel — Staff KPI & SLA PDF', group: 'Admin Panel' },
];

export const DEFAULT_DOC_HTML = `
<section id="quick-start" class="doc-section">
  <h2>1. Quick Start — What Do You Want To Do?</h2>
  <p>Welcome to the <strong>SCOT Facility Management System</strong> interactive guide. Click any card below to jump straight to step-by-step instructions, or click any screenshot anywhere in this guide to zoom in full screen.</p>

  <div class="doc-card-grid">
    <a href="#book-room" class="doc-quick-card card-indigo">
      <div class="doc-card-tag">4 Steps · Instant Approval</div>
      <h4>Book a Classroom or Lab</h4>
      <p>Reserve rooms in Building 1 or Building 2 with live built-in hardware tags, overlap locks &amp; calendar invites.</p>
    </a>
    <a href="#equipment-room-checked" class="doc-quick-card card-amber">
      <div class="doc-card-tag">Amber · Room-Checked</div>
      <h4>Book Projector, Monitor or Extension Cord</h4>
      <p>Smart schedule checks, free equipped classroom suggestions &amp; 1-click switch to Book Room.</p>
    </a>
    <a href="#equipment-portable" class="doc-quick-card card-teal">
      <div class="doc-card-tag">Teal · Zero Interference</div>
      <h4>Book Camera, Tripod, Sound System or Whiteboard</h4>
      <p>Assign portable equipment directly to your booked room in 1 click without overlap blocks.</p>
    </a>
    <a href="#admin-panel" class="doc-quick-card card-purple">
      <div class="doc-card-tag">5 Admin Tabs</div>
      <h4>Administrator Management</h4>
      <p>Approve/reject bookings, edit live equipment stock &amp; room tags, export Excel/PDF &amp; view Staff SLA KPIs.</p>
    </a>
  </div>

  <h3>Essential Campus Rules at a Glance</h3>
  <div class="doc-table-wrap">
    <table>
      <thead>
        <tr>
          <th>Policy</th>
          <th>How It Works</th>
        </tr>
      </thead>
      <tbody>
        <tr><td><strong>Authorized Accounts</strong></td><td>Only official <code>@scot.lk</code> Google Workspace accounts can sign in.</td></tr>
        <tr><td><strong>Room Booking Buffer</strong></td><td>Book today or any future date. Same-day bookings require at least a <strong>1-hour advance buffer</strong>.</td></tr>
        <tr><td><strong>No Equipment in Room Notes</strong></td><td>Never request equipment inside the Book Room <em>Special Requirement</em> box — always use <strong>Book Equipment</strong>.</td></tr>
        <tr><td><strong>Equipment 3-Day Rule</strong></td><td>All equipment requests must be made at least <strong>3 days in advance</strong>.</td></tr>
        <tr><td><strong>Amber (Room-Checked)</strong></td><td><strong>Monitor, Projector, Extension Cord</strong> check room bookings, time-slot overlaps, and suggest available equipped classrooms.</td></tr>
        <tr><td><strong>Teal (Portable / Direct)</strong></td><td><strong>Camera (Qty 2), Tripod (Qty 2), PA / Sound System (Qty 1), Portable Whiteboard (Qty 1)</strong> have zero overlap interference — only daily total quantity applies.</td></tr>
      </tbody>
    </table>
  </div>
</section>

<section id="getting-started" class="doc-section">
  <h2>2. Getting Started — Sign In &amp; Navigation</h2>
  <p>Access the live portal anytime at <a href="https://class-room-management-system.vercel.app" target="_blank" rel="noopener">class-room-management-system.vercel.app</a> from desktop, tablet, or mobile.</p>

  <figure class="doc-figure">
    <div class="doc-img-shell">
      <img src="/docs-images/01-login.png" alt="SCOT Facility Management System Google Sign-In Screen" />
      <span class="doc-zoom-hint">Click image to zoom HD</span>
    </div>
    <figcaption>Figure 1: Secure @scot.lk Google Workspace Sign-In Screen</figcaption>
    <div class="doc-callouts">
      <div class="doc-callout-pill"><span class="pin">1</span> Only <strong>@scot.lk</strong> accounts are permitted — external Gmail accounts are automatically blocked.</div>
      <div class="doc-callout-pill"><span class="pin">2</span> Click <strong>Continue with Google</strong> to authenticate in one click.</div>
    </div>
  </figure>

  <p>Right after signing in, the branded <strong>SCOT Facility Management System</strong> welcome screen appears briefly while your live campus schedules, room tags, and equipment stock sync.</p>

  <figure class="doc-figure">
    <div class="doc-img-shell">
      <img src="/docs-images/02-welcome-splash.png" alt="Branded SCOT Facility Management System Welcome Screen" />
      <span class="doc-zoom-hint">Click image to zoom HD</span>
    </div>
    <figcaption>Figure 2: Branded SCOT Campus Welcome Loading Screen</figcaption>
  </figure>
</section>

<section id="dashboard" class="doc-section">
  <h2>3. Dashboard Overview</h2>
  <p>Your <strong>Dashboard</strong> brings together personal booking statistics, the interactive booking calendar, today's campus schedule feed, and a live daily Gantt timeline.</p>

  <figure class="doc-figure">
    <div class="doc-img-shell">
      <img src="/docs-images/03-dashboard.png" alt="Main Dashboard with Stats, Calendar and Today's Bookings" />
      <span class="doc-zoom-hint">Click image to zoom HD</span>
    </div>
    <figcaption>Figure 3: Main Dashboard — Stats, Monthly Calendar &amp; Today's Bookings</figcaption>
    <div class="doc-callouts">
      <div class="doc-callout-pill"><span class="pin">1</span> <strong>Top Stat Cards:</strong> Real-time counts for My Bookings, My Pending, My Approved &amp; My Today.</div>
      <div class="doc-callout-pill"><span class="pin">2</span> <strong>Book a Room Button:</strong> 1-click shortcut to start a new classroom reservation.</div>
      <div class="doc-callout-pill"><span class="pin">3</span> <strong>Booking Calendar:</strong> Color-coded sessions by room; click any booking for details or any date for the Day View modal.</div>
      <div class="doc-callout-pill"><span class="pin">4</span> <strong>Today's Bookings:</strong> Chronological list of every active session across campus today.</div>
    </div>
  </figure>
</section>

<section id="calendar-gantt" class="doc-section">
  <h2>4. Full Calendar &amp; Daily Gantt Chart Views</h2>

  <h3>Full Screen Calendar View</h3>
  <p>Open <strong>Calendar</strong> from the top navigation bar for a spacious view of all campus reservations across <strong>Month, Week, Day,</strong> and <strong>Agenda</strong> modes. Official <strong>Sri Lankan Mercantile &amp; Full Moon Poya Holidays</strong> are displayed automatically in rose-pink banners.</p>

  <figure class="doc-figure">
    <div class="doc-img-shell">
      <img src="/docs-images/04-calendar.png" alt="Full Screen Calendar View with Holidays" />
      <span class="doc-zoom-hint">Click image to zoom HD</span>
    </div>
    <figcaption>Figure 4: Full Screen Calendar with Month / Week / Day / Agenda Views &amp; Holidays</figcaption>
  </figure>

  <h3>Daily Gantt Chart &amp; 1-Click PDF Schedule Export</h3>
  <p>Open <strong>Gantt Chart</strong> to inspect all 15 classrooms side-by-side from <strong>08:00 to 18:00</strong>, grouped into <strong>Building 1</strong> and <strong>Building 2</strong>.</p>

  <figure class="doc-figure">
    <div class="doc-img-shell">
      <img src="/docs-images/05-gantt-chart.png" alt="Daily Gantt Chart View and Download PDF Button" />
      <span class="doc-zoom-hint">Click image to zoom HD</span>
    </div>
    <figcaption>Figure 5: Building-Grouped Daily Gantt Timeline with 1-Click PDF Download</figcaption>
    <div class="doc-callouts">
      <div class="doc-callout-pill"><span class="pin">1</span> <strong>Date Navigation:</strong> Use arrows, the date picker, or <strong>Today</strong> to inspect any day.</div>
      <div class="doc-callout-pill"><span class="pin">2</span> <strong>Download PDF:</strong> Generates a print-ready landscape PDF schedule (<code>SCOT_Classroom_Schedule_YYYY-MM-DD.pdf</code>).</div>
      <div class="doc-callout-pill"><span class="pin">3</span> <strong>Interactive Blocks:</strong> Click any colored block to view full lecturer, department, seat, and special note details.</div>
    </div>
  </figure>
</section>

<section id="book-room" class="doc-section">
  <h2>5. How to Book a Room (4-Step Wizard)</h2>
  <p>Click <strong>Book Room</strong> in the navigation bar to reserve one or multiple classrooms or laboratories.</p>

  <h3>Step 1: Select Building</h3>
  <p>Pick either <strong>Building 1 (Main)</strong> (9 rooms/labs) or <strong>Building 2 (New)</strong> (6 rooms including Library) and click <strong>Continue &rarr;</strong>.</p>

  <figure class="doc-figure">
    <div class="doc-img-shell">
      <img src="/docs-images/06-book-room-step1-building.png" alt="Book Room Step 1 Select Building" />
      <span class="doc-zoom-hint">Click image to zoom HD</span>
    </div>
    <figcaption>Figure 6: Step 1 — Choose Building 1 (Main) or Building 2 (New)</figcaption>
  </figure>

  <h3>Step 2: Select Room(s) &amp; Check Live Built-In Equipment Tags</h3>
  <p>Every classroom card displays its live <strong>Expandable / Non-Expandable capacity</strong> and its live <strong>Built-In Equipment Tags</strong> (synced automatically with Admin Panel &amp; Book Equipment). You can select one or <strong>multiple rooms</strong> in a single booking.</p>

  <figure class="doc-figure">
    <div class="doc-img-shell">
      <img src="/docs-images/07-book-room-step2-rooms.png" alt="Book Room Step 2 Room Selection with Equipment Tags" />
      <span class="doc-zoom-hint">Click image to zoom HD</span>
    </div>
    <figcaption>Figure 7: Step 2 — Classroom Cards with Capacity Badges &amp; Live Equipment Tags</figcaption>
    <div class="doc-callouts">
      <div class="doc-callout-pill"><span class="pin">1</span> <strong>Multi-Room Support:</strong> Click multiple cards if your event needs adjacent rooms.</div>
      <div class="doc-callout-pill"><span class="pin">2</span> <strong>Expandable Rooms</strong> (Board Room, Computer Lab, ME Lab, Library) show base &amp; max capacity.</div>
      <div class="doc-callout-pill"><span class="pin">3</span> <strong>Live Equipment Chips:</strong> Shows Monitor, Projector, Chromecast, Extension Cord &amp; Admin custom tags.</div>
    </div>
  </figure>

  <h3>Step 3: Fill Booking Details</h3>
  <div class="doc-alert alert-red">
    <strong>Important Rule — Special Requirement Box:</strong> Never request Projectors, Monitors, Extension Cords, Cameras, or Sound Systems in the <em>Special Requirement</em> field. A red warning banner inside Step 3 links directly to the <strong>Book Equipment</strong> tab for all hardware requests.
  </div>

  <figure class="doc-figure">
    <div class="doc-img-shell">
      <img src="/docs-images/08-book-room-step3-details.png" alt="Book Room Step 3 Booking Details Form with Red No-Equipment Warning" />
      <span class="doc-zoom-hint">Click image to zoom HD</span>
    </div>
    <figcaption>Figure 8: Step 3 — Facilities Summary, Date/Time (1-Hr Buffer), Red No-Equipment Notice &amp; Recipients</figcaption>
    <div class="doc-callouts">
      <div class="doc-callout-pill"><span class="pin">1</span> <strong>Included Facilities Box:</strong> Confirms all hardware built into your selected room.</div>
      <div class="doc-callout-pill"><span class="pin">2</span> <strong>Date &amp; 1-Hour Buffer:</strong> Same-day bookings automatically allow only times &ge; 1 hour ahead.</div>
      <div class="doc-callout-pill"><span class="pin">3</span> <strong>Seats Field:</strong> Appears only for Expandable rooms and blocks exceeding Max Capacity.</div>
      <div class="doc-callout-pill"><span class="pin">4</span> <strong>Book For &amp; Supervisor:</strong> Add <code>@scot.lk</code> recipients (or click <em>+ Add Myself</em>) and choose your Supervisor.</div>
    </div>
  </figure>

  <h3>Step 4: Review &amp; Confirm</h3>
  <p>Check all details and the Calendar Invitation Recipients list, then click <strong>Confirm Booking</strong>. Automatic concurrency locks prevent double bookings, auto-approve instantly, send <code>.ics</code> calendar invites, and alert campus support staff.</p>

  <figure class="doc-figure">
    <div class="doc-img-shell">
      <img src="/docs-images/09-book-room-step4-review.png" alt="Book Room Step 4 Review and Confirm Summary" />
      <span class="doc-zoom-hint">Click image to zoom HD</span>
    </div>
    <figcaption>Figure 9: Step 4 — Final Review &amp; Instant Confirmation</figcaption>
  </figure>

  <h3>Campus Rooms Reference Table</h3>
  <div class="doc-table-wrap">
    <table>
      <thead>
        <tr><th>Building</th><th>Room / Lab</th><th>Seating Type &amp; Limit</th><th>Default Built-In Equipment</th></tr>
      </thead>
      <tbody>
        <tr><td>Building 1 (Main)</td><td><strong>Board Room</strong></td><td>Expandable · 10 (Max 12)</td><td>Monitor (HDMI), Projector 1, Chromecast, Extension Cord</td></tr>
        <tr><td>Building 1 (Main)</td><td><strong>E&amp;E Lab</strong></td><td>Non-Expandable · Max 40</td><td>Monitor (HDMI), Projector 2, Chromecast, Extension Cord</td></tr>
        <tr><td>Building 1 (Main)</td><td><strong>Admission Office</strong></td><td>Non-Expandable · Max 12</td><td>Standard seating (No built-in AV)</td></tr>
        <tr><td>Building 1 (Main)</td><td><strong>Classrooms 101 / 102 / 103</strong></td><td>Non-Expandable · Max 24</td><td>Monitor (HDMI), Projector 1, Extension Cord</td></tr>
        <tr><td>Building 1 (Main)</td><td><strong>Computer Lab</strong></td><td>Expandable · 20 (Max 24)</td><td>Monitor (HDMI), Projector 1, Extension Cord</td></tr>
        <tr><td>Building 1 (Main)</td><td><strong>Admin Room</strong></td><td>Non-Expandable · Max 1</td><td>Extension Cord</td></tr>
        <tr><td>Building 1 (Main)</td><td><strong>ME Lab</strong></td><td>Expandable · 20 (Max 24)</td><td>Monitor (HDMI), Projector 1, Chromecast, Extension Cord</td></tr>
        <tr><td>Building 2 (New)</td><td><strong>Library</strong></td><td>Expandable · 24 (Max 32)</td><td>Extension Cord</td></tr>
        <tr><td>Building 2 (New)</td><td><strong>Classrooms 101 / 102 / 201 / 202 / 301</strong></td><td>Non-Expandable · Max 24</td><td>Monitor (HDMI), Projector 1, Extension Cord</td></tr>
      </tbody>
    </table>
  </div>
</section>

<section id="book-equipment" class="doc-section">
  <h2>6. How to Book Equipment (3-Step Smart Wizard)</h2>
  <p>Open <strong>Book Equipment</strong> to reserve hardware at least <strong>3 days in advance</strong>. First select your <strong>Booking Date</strong> at the top so live remaining stock updates on every item card.</p>

  <figure class="doc-figure">
    <div class="doc-img-shell">
      <img src="/docs-images/10-book-eq-step0-catalog.png" alt="Book Equipment Step 1 Color-Coded Catalog" />
      <span class="doc-zoom-hint">Click image to zoom HD</span>
    </div>
    <figcaption>Figure 10: Book Equipment Step 1 — 3-Day Date Picker, Amber vs Teal Color Tiers &amp; Live Room Sync</figcaption>
    <div class="doc-callouts">
      <div class="doc-callout-pill pill-amber"><span class="pin">1</span> <strong>Amber Cards (Room-Checked):</strong> Monitor, Projector, Extension Cord — checks room schedules, time overlaps &amp; equipped rooms.</div>
      <div class="doc-callout-pill pill-teal"><span class="pin">2</span> <strong>Teal Cards (Portable / Direct):</strong> Camera (2), Tripod (2), PA / Sound System (1), Portable Whiteboard (1) — zero overlap interference.</div>
      <div class="doc-callout-pill"><span class="pin">3</span> <strong>In X rooms Pill:</strong> Live count of campus rooms that already include that item (synced from Book Room tags).</div>
      <div class="doc-callout-pill pill-red"><span class="pin">4</span> <strong>Fully Booked Lock:</strong> Portable/Generator items at 0 remaining lock automatically with a hover explanation.</div>
    </div>
  </figure>

  <h3>How the Smart Equipment Logic Works</h3>
  <div class="doc-flow">
    <div class="doc-flow-top">Step 1: Pick Booking Date (&ge; 3 Days Advance) &amp; Select Equipment</div>
    <div class="doc-flow-arrow">&darr;</div>
    <div class="doc-flow-cols">
      <div class="doc-flow-box flow-amber">
        <span class="flow-badge">Amber · Monitor / Projector / Extension Cord</span>
        <ol>
          <li>Choose <strong>Venue / Location</strong> (Date is already carried from Step 1)</li>
          <li>Choose <strong>Start Time &amp; End Time</strong></li>
          <li><strong>After selecting time</strong>, checks room &amp; time overlaps:
            <ul>
              <li>Room booked by <em>someone else</em> &rarr; Hard-Block Popup</li>
              <li>Own booked room or free room &rarr; Opens <strong>Available Equipped Rooms Panel &amp; Popup</strong></li>
              <li>Click <strong>Book This Room &rarr;</strong> OR enter compulsory reason &rarr; <strong>Supervisor Email Chain</strong></li>
            </ul>
          </li>
        </ol>
      </div>
      <div class="doc-flow-box flow-teal">
        <span class="flow-badge">Teal · Camera / Tripod / Sound System / Whiteboard</span>
        <ol>
          <li><strong>Zero room or time-overlap interference</strong></li>
          <li>Shows <strong>Your Booked Rooms Summary</strong> right at the top of Step 2</li>
          <li>Click <strong>Assign to This Room</strong> to auto-fill Venue, Time, Department, Reason &amp; Recipients</li>
          <li>Enforces <strong>daily total stock quantity</strong> only (e.g., 2 Cameras/Tripods, 1 Sound System, 1 Whiteboard)</li>
        </ol>
      </div>
      <div class="doc-flow-box flow-slate">
        <span class="flow-badge">Generator Only</span>
        <ol>
          <li>Simplified <strong>Building 1</strong> backup power form</li>
          <li>No Department field needed</li>
          <li>Checks daily Qty 1 &amp; overlapping time slots</li>
        </ol>
      </div>
    </div>
  </div>

  <h3 id="equipment-room-checked">Scenario A: Booking Monitor, Projector or Extension Cord (Amber)</h3>
  <p>On Step 2, pick your <strong>Venue / Location</strong> and then your <strong>Start Time &amp; End Time</strong>. Immediately after selecting time, if your chosen location lacks that built-in equipment while equipped classrooms are open, the <strong>Available Equipped Rooms</strong> popup and inline panel open automatically:</p>

  <figure class="doc-figure">
    <div class="doc-img-shell">
      <img src="/docs-images/11-book-eq-equipped-popup.png" alt="Available Equipped Rooms Suggestion Popup Modal" />
      <span class="doc-zoom-hint">Click image to zoom HD</span>
    </div>
    <figcaption>Figure 11: "Rooms With This Equipment Are Available!" Popup Modal</figcaption>
    <div class="doc-callouts">
      <div class="doc-callout-pill pill-emerald"><span class="pin">1</span> Rooms free during your exact requested slot appear first with green <strong>Free 09:00–11:00</strong> badges.</div>
      <div class="doc-callout-pill"><span class="pin">2</span> Click <strong>Book This Room &rarr;</strong> to switch straight to Book Room with Building, Room, Date &amp; Time pre-filled.</div>
      <div class="doc-callout-pill pill-red"><span class="pin">3</span> Still need the non-equipped venue? Enter a <strong>compulsory reason</strong> — your Supervisor is notified in the <strong>same booking email chain</strong>.</div>
    </div>
  </figure>

  <figure class="doc-figure">
    <div class="doc-img-shell">
      <img src="/docs-images/12-book-eq-step1-panel.png" alt="Book Equipment Step 2 Form Showing Location, Time, and Inline Panel Below Time" />
      <span class="doc-zoom-hint">Click image to zoom HD</span>
    </div>
    <figcaption>Figure 12: Step 2 Layout — Booking Date Summary Bar, Venue, Start/End Time &amp; Inline Equipped Rooms Panel</figcaption>
  </figure>

  <h3 id="equipment-portable">Scenario B: Booking Portable Gear (Camera, Tripod, Sound System, Portable Whiteboard)</h3>
  <p>When booking portable items, no conflict popups interrupt you. Step 2 displays your upcoming booked classrooms so you can link the equipment to your room session in 1 click:</p>

  <figure class="doc-figure">
    <div class="doc-img-shell">
      <img src="/docs-images/13-book-eq-portable-assign.png" alt="Portable Equipment Assign to Your Booked Room Allocation Panel" />
      <span class="doc-zoom-hint">Click image to zoom HD</span>
    </div>
    <figcaption>Figure 13: Portable Equipment — 1-Click "Assign to Your Booked Room Allocation" Panel</figcaption>
    <div class="doc-callouts">
      <div class="doc-callout-pill pill-teal"><span class="pin">1</span> Lists all your active booked rooms, highlighting matches for your chosen date.</div>
      <div class="doc-callout-pill pill-emerald"><span class="pin">2</span> Clicking <strong>Assign to This Room</strong> auto-fills Venue, Start/End Time, Department, Reason &amp; Recipients.</div>
    </div>
  </figure>
</section>

<section id="my-bookings" class="doc-section">
  <h2>7. Managing &amp; Cancelling Bookings (My Bookings)</h2>
  <p>Visit <strong>My Bookings</strong> to view all your classroom and equipment reservations side-by-side and safely cancel any upcoming reservation if plans change.</p>

  <figure class="doc-figure">
    <div class="doc-img-shell">
      <img src="/docs-images/14-my-bookings.png" alt="My Bookings Page with Room and Equipment Tabs" />
      <span class="doc-zoom-hint">Click image to zoom HD</span>
    </div>
    <figcaption>Figure 14: My Bookings — Room Bookings &amp; Equipment Bookings Tabs</figcaption>
  </figure>

  <p>Clicking <strong>Cancel</strong> opens a centered confirmation dialog showing the exact room/items, date, and time before cancelling. Confirmed cancellations immediately release the room slot or equipment stock and send cancellation notices.</p>

  <figure class="doc-figure">
    <div class="doc-img-shell">
      <img src="/docs-images/15-my-bookings-cancel.png" alt="Cancel Room Booking Confirmation Dialog" />
      <span class="doc-zoom-hint">Click image to zoom HD</span>
    </div>
    <figcaption>Figure 15: Safe Cancellation Confirmation Modal</figcaption>
  </figure>
</section>

<section id="admin-panel" class="doc-section">
  <h2>8. Administrator Panel Guide</h2>
  <p>Campus Administrators can manage all reservations, live inventory stock, classroom hardware tags, Excel/CSV exports, and Supporting Staff SLA KPIs from <strong>Admin Panel</strong> (<code>/admin</code>).</p>

  <h3>Tabs 1 &amp; 2: Room Bookings &amp; Equipment Bookings</h3>
  <p>Search and filter across all campus bookings, approve or reject with an emailed reason, and export date-filtered <strong>Excel (<code>.xlsx</code>)</strong> and <strong>CSV</strong> reports.</p>
  <figure class="doc-figure">
    <div class="doc-img-shell">
      <img src="/docs-images/16-admin-bookings.png" alt="Admin Panel Room and Equipment Bookings Management" />
      <span class="doc-zoom-hint">Click image to zoom HD</span>
    </div>
    <figcaption>Figure 16: Admin Panel — Bookings Management, Filters &amp; Excel/CSV Exports</figcaption>
  </figure>

  <h3>Tab 3: Manage Equipment Inventory Catalog</h3>
  <p>Add new equipment items, adjust live stock counts with <code>-</code> / <code>+</code> buttons, edit details, or soft-delete items. Changes sync immediately to the <strong>Book Equipment</strong> portal.</p>
  <figure class="doc-figure">
    <div class="doc-img-shell">
      <img src="/docs-images/17-admin-catalog.png" alt="Admin Panel Equipment Inventory Catalog" />
      <span class="doc-zoom-hint">Click image to zoom HD</span>
    </div>
    <figcaption>Figure 17: Admin Panel — Live Equipment Inventory &amp; Stock Controls</figcaption>
  </figure>

  <h3>Tab 4: Classroom Equipment Tags &amp; Facilities</h3>
  <p>Click <strong>Edit Tags</strong> on any classroom to toggle Monitor, Projector, Chromecast, Extension Cord, link catalog items in 1 click, add custom tags, or edit Expandable seat limits. Updates sync live to <strong>Book Room</strong> and <strong>Book Equipment</strong> immediately.</p>
  <figure class="doc-figure">
    <div class="doc-img-shell">
      <img src="/docs-images/18-admin-room-tags.png" alt="Admin Panel Classroom Equipment Tags and Facilities" />
      <span class="doc-zoom-hint">Click image to zoom HD</span>
    </div>
    <figcaption>Figure 18: Admin Panel — Classroom Equipment Tags (Synced Live Across All Screens)</figcaption>
  </figure>

  <h3>Tab 5: Supporting Staff KPI &amp; Operations Analysis</h3>
  <p>Monitor live SLA grades (<code>A</code>–<code>F</code>), mobile Mark-as-Read lead times, Room Key Handover / Equipment Issue completion speeds, overdue warnings, and download an executive <strong>Full KPI Report (PDF)</strong>.</p>
  <figure class="doc-figure">
    <div class="doc-img-shell">
      <img src="/docs-images/19-admin-kpi.png" alt="Admin Panel Staff KPI and Operations Analysis" />
      <span class="doc-zoom-hint">Click image to zoom HD</span>
    </div>
    <figcaption>Figure 19: Admin Panel — Supporting Staff SLA Analytics &amp; Executive PDF Export</figcaption>
  </figure>
</section>

<section id="notifications" class="doc-section">
  <h2>9. Automated Emails, Calendar Invites &amp; Alerts</h2>
  <div class="doc-table-wrap">
    <table>
      <thead>
        <tr><th>Event</th><th>Recipients</th><th>What Is Sent</th></tr>
      </thead>
      <tbody>
        <tr><td><strong>New Room Booking</strong></td><td>Book For + Supervisor + <code>dayananda@scot.lk</code> + Staff Mobile App</td><td><code>.ics</code> calendar invite, room details, setup notes &amp; instant mobile push</td></tr>
        <tr><td><strong>Room Cancelled / Rejected</strong></td><td>Book For + Supervisor + <code>dayananda@scot.lk</code> + Staff Mobile App</td><td>Cancellation/rejection status update with reason</td></tr>
        <tr><td><strong>New Equipment Booking</strong></td><td>Creator + Book For + Supervisor + Equipment Team (<code>dayananda</code>, <code>ishan.madhuranga</code>, <code>disitha</code>, <code>menura</code>, <code>krishan</code>)</td><td><code>.ics</code> calendar invite, items/qty, location &amp; assigned room summary</td></tr>
        <tr><td><strong>Equipped Rooms Skipped</strong></td><td><strong>Supervisor (To)</strong> + Requester &amp; Book For (CC) — <em>Same Email Chain</em></td><td>Threaded reply (<code>In-Reply-To</code>) with override reason + table of available equipped rooms &amp; free slots</td></tr>
        <tr><td><strong>13:00 Day-Before Reminder</strong></td><td><code>ishan.madhuranga@scot.lk</code>, <code>disitha@scot.lk</code></td><td>Automated daily schedule of all equipment bookings for tomorrow</td></tr>
        <tr><td><strong>Room Ready &amp; Key Handover</strong></td><td><code>ishan.madhuranga</code>, <code>disitha</code>, <code>menura</code>, <code>krishan</code></td><td>Confirmation timestamp &amp; staff name from Mobile App</td></tr>
        <tr><td><strong>Equipment Issued</strong></td><td><code>ishan.madhuranga@scot.lk</code>, <code>disitha@scot.lk</code></td><td>Handover confirmation from Mobile App</td></tr>
        <tr><td><strong>Overdue SLA Warning</strong></td><td><code>ishan.madhuranga@scot.lk</code>, <code>disitha@scot.lk</code> + Urgent Mobile Push</td><td>Automated 5-min server alert if start time passes without Done/Issued</td></tr>
      </tbody>
    </table>
  </div>
</section>

<section id="faq" class="doc-section">
  <h2>10. Frequently Asked Questions (FAQ)</h2>
  <div class="doc-faq-list">
    <details open>
      <summary>Why can't I sign in with my personal Gmail account?</summary>
      <p>The portal is strictly restricted to official <code>@scot.lk</code> Google Workspace accounts for campus security. Choose your <code>@scot.lk</code> account in the Google Sign-In window.</p>
    </details>
    <details>
      <summary>Why are earlier time slots hidden when booking a room for today?</summary>
      <p>Same-day room reservations enforce a <strong>1-hour preparation buffer</strong> so supporting staff have enough time to open and prepare the room.</p>
    </details>
    <details>
      <summary>Why can't I book equipment for tomorrow?</summary>
      <p>Equipment bookings require at least <strong>3 days advance notice</strong>. Click the <strong>Earliest</strong> button next to the date input on Step 1 to select the first eligible date.</p>
    </details>
    <details>
      <summary>Will booking a PA / Sound System, Camera, Tripod, or Portable Whiteboard conflict with my booked classroom?</summary>
      <p>No! Portable equipment (Teal cards) has <strong>zero room or time-overlap interference</strong>. Simply click <strong>Assign to This Room</strong> inside the <em>Assign to Your Booked Room Allocation</em> panel on Step 2.</p>
    </details>
    <details>
      <summary>What if I booked Library and still need a Projector for my own session?</summary>
      <p>Your own room booking will never hard-block you. After selecting Library and your time slot, the Available Equipped Rooms panel opens — you can either click <strong>Book This Room &rarr;</strong> to move to an equipped room, or enter a compulsory reason (which automatically notifies your Supervisor in the booking email chain).</p>
    </details>
    <details>
      <summary>How can Administrators update this User Manual?</summary>
      <p>Authorized administrators can open <a href="/doc/edit"><code>/doc/edit</code></a> to edit text visually, modify the raw HTML directly, insert screenshots from the gallery, and publish updates live to <code>/doc</code> immediately.</p>
    </details>
  </div>
</section>
`;
