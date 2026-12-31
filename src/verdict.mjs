// verdict.mjs — turn observed facts into one word, one sentence, and a list of
// reasons. Every reason carries the evidence it came from.

const SEV = { blocker: 2, warning: 1, info: 0 };

function flag(code, severity, label, detail) {
  return { code, severity, label, detail };
}

export function buildVerdict(facts) {
  const flags = [...((facts && facts.extraFlags) || [])];
  const now = facts.now ? new Date(facts.now) : new Date();
  const age = facts.ageDays;

  if (facts.isListingPage) {
    return {
      verdict: 'UNVERIFIABLE',
      headline: "That is a list of postings, not one posting. Paste the link to a single posting.",
      score: 0,
      flags: [
        {
          code: 'listing_page',
          severity: 'blocker',
          label: 'Listing page',
          detail: 'the link opens a search or board page, so there is no single posting to judge',
        },
      ],
    };
  }

  // ---- link state -------------------------------------------------------
  if (facts.http.blocked) {
    flags.push(flag('blocked', 'blocker', 'Site refused the check', facts.http.blockReason));
  } else if (facts.http.unreadable) {
    flags.push(flag('unreadable', 'blocker', 'Page is built by JavaScript', facts.http.unreadableReason));
  } else if (!facts.http.ok) {
    flags.push(flag('unreachable', 'blocker', 'Could not reach the page', facts.http.error || 'the request failed'));
  } else if (facts.http.status >= 400) {
    flags.push(flag('http_error', 'blocker', `Link returns HTTP ${facts.http.status}`, `the server answered ${facts.http.status} for ${facts.finalUrl}`));
  }

  let landedOnListing = false;
  try {
    const path = new URL(facts.http.finalUrl).pathname;
    landedOnListing = /(\/search\b|\/jobs\/?$|\/careers\/?$|^\/?$|\/job-listings|\/internships\/?$)/i.test(path);
  } catch {
    landedOnListing = false;
  }
  const movedAway =
    Boolean(facts.http.redirects && facts.http.redirects.length) &&
    Boolean(facts.http.finalUrl) &&
    (facts.http.idLost || (landedOnListing && facts.platform !== 'generic'));

  if (movedAway) {
    flags.push(
      flag(
        'redirected_away',
        'blocker',
        'Posting is gone',
        `the link redirected to ${facts.http.finalUrl}, a listing page rather than the posting`
      )
    );
  }

  if (facts.enrichment && facts.enrichment.exists === false) {
    flags.push(
      flag('removed_from_board', 'blocker', 'Removed from the board',
        `the board's own record for this posting returns "not found"`)
    );
  }

  // ---- accepting applications -------------------------------------------
  if (facts.accepting && facts.accepting.state === 'closed') {
    flags.push(flag('closed', 'blocker', 'Applications are closed', facts.accepting.evidence));
  }

  if (facts.deadline && facts.deadline.passed) {
    flags.push(
      flag('deadline_passed', 'blocker', `Apply-by date passed`,
        `the page says "${facts.deadline.raw}", which was ${facts.deadline.daysPast} days ago`)
    );
  }

  // ---- age --------------------------------------------------------------
  if (age == null) {
    flags.push(
      flag('age_unknown', 'warning', 'Age unknown',
        'the page states no posting date and the board publishes none, so its age cannot be verified')
    );
  } else {
    if (age > 365) {
      flags.push(flag('ancient', 'warning', `${age} days old`, `posted ${facts.posted.at.slice(0, 10)}, over a year ago`));
    } else if (age > 90) {
      flags.push(flag('stale', 'warning', `${age} days old`, `posted ${facts.posted.at.slice(0, 10)}, over three months ago`));
    }
  }

  // ---- what the page claims vs what is true -----------------------------
  if (facts.label && age != null) {
    const labelDays = facts.label.days;
    if (facts.label.saturated && age > 30) {
      flags.push(
        flag('label_capped', 'warning', 'Date label hides the age',
          `the page shows "${facts.label.raw}", a capped label, while the posting is actually ${age} days old`)
      );
    } else if (labelDays != null && age - labelDays > 14) {
      flags.push(
        flag('label_understates', 'warning', 'Label understates the age',
          `the page shows "${facts.label.raw}" but the posting's own record says ${age} days`)
      );
    }
  }

  if (facts.dateConflict) {
    flags.push(flag('date_conflict', 'warning', 'Two dates disagree', facts.dateConflict));
  }

  // ---- pay --------------------------------------------------------------
  if (facts.pay.kind === 'unpaid') {
    flags.push(flag('unpaid', 'warning', 'Unpaid', facts.pay.evidence || 'the posting states it is unpaid'));
  } else if (facts.pay.kind === 'not_disclosed') {
    flags.push(flag('pay_not_disclosed', 'warning', 'Pay not disclosed', 'the posting says the pay is not disclosed'));
  } else if (facts.pay.kind === 'none') {
    flags.push(flag('no_pay', 'warning', 'No pay stated', 'nothing on the page states a stipend or salary'));
  }

  // ---- application route ------------------------------------------------
  if (facts.http.ok && !facts.http.blocked && facts.accepting.state !== 'closed' && !facts.apply.found) {
    flags.push(flag('no_apply_control', 'warning', 'No apply button found',
      'the page has no visible apply control, so the route to apply is unclear'));
  }

  const personal = (facts.contacts || []).filter((c) => c.personal);
  if (personal.length) {
    flags.push(
      flag('personal_mailbox', 'warning', 'Personal email address',
        `${personal.map((p) => p.address).join(', ')} — a free mailbox rather than a company domain`)
    );
  }

  if (facts.extras.badge && facts.accepting.state === 'closed') {
    flags.push(
      flag('badge_contradiction', 'info', 'Page contradicts itself',
        `it still carries the "${facts.extras.badge}" badge while saying applications are closed`)
    );
  }

  if (facts.extras.applicants && facts.extras.applicants >= 500) {
    flags.push(
      flag('crowded', 'info', `${facts.extras.applicants} applicants`,
        'a very large applicant count for one posting')
    );
  }

  // A page that never loaded a posting cannot be judged on what it lacks.
  const ABSENCE = new Set(['age_unknown', 'no_pay', 'no_apply_control', 'pay_not_disclosed', 'unpaid']);
  const postingLoaded = !flags.some((f) => f.severity === 'blocker');
  let shown = postingLoaded ? flags : flags.filter((f) => !ABSENCE.has(f.code));
  // A saved text capture shows no buttons, so do not fault it for missing one.
  if (facts.captured) shown = shown.filter((f) => f.code !== 'no_apply_control');

  const blockers = shown.filter((f) => f.severity === 'blocker');
  const warnings = shown.filter((f) => f.severity === 'warning');

  const cap = (t) => {
    const s = String(t || '').trim().replace(/\s+/g, ' ').replace(/\.+$/, '');
    return s ? s.charAt(0).toUpperCase() + s.slice(1) + '.' : '';
  };
  const has = (code) => flags.find((f) => f.code === code);

  const skipSentence = (f) => {
    if (f.code === 'http_error') return `Dead. The link returns HTTP ${facts.http.status} — no posting behind it.`;
    if (f.code === 'redirected_away') return 'Dead. The posting is gone; the link now lands on a listing page.';
    if (f.code === 'removed_from_board') return 'Dead. The board that published it no longer has this posting.';
    if (f.code === 'closed') {
      const d = facts.deadline;
      return d ? `Dead. Applications are closed; the apply-by date was ${d.raw.replace(/^apply by\s*/i, '')}.` : `Dead. ${cap(f.detail)}`;
    }
    if (f.code === 'deadline_passed') {
      return `Dead. The apply-by date (${facts.deadline.raw.replace(/^apply by\s*/i, '')}) passed ${facts.deadline.daysPast} days ago.`;
    }
    return `Dead. ${cap(f.detail)}`;
  };

  let verdict;
  let headline;

  if (facts.http.blocked || facts.http.unreadable || !facts.http.ok) {
    verdict = 'UNVERIFIABLE';
    headline = facts.http.blocked
      ? `Can't verify. ${cap(facts.http.blockReason)}`
      : facts.http.unreadable
      ? `Can't verify. ${cap(facts.http.unreadableReason)}`
      : `Can't verify. ${cap(`the request failed: ${facts.http.error}`)}`;
  } else if (blockers.length) {
    verdict = 'SKIP';
    // lead with the most concrete blocker
    const order = ['http_error', 'redirected_away', 'removed_from_board', 'closed', 'deadline_passed'];
    const lead = order.map((c) => blockers.find((b) => b.code === c)).find(Boolean) || blockers[0];
    headline = skipSentence(lead);
  } else if (warnings.length) {
    verdict = 'CAUTION';
    const lead = warnings[0];
    const stateWord = facts.accepting && facts.accepting.state === 'open' ? 'Live' : 'Listed';
    headline = `${stateWord}, but ${lead.label.toLowerCase()} — ${lead.detail}.`;
  } else {
    verdict = 'APPLY';
    const bits = [];
    if (age != null) bits.push(age === 0 ? 'posted today' : `${age} days old`);
    if (facts.pay.kind === 'amount') bits.push(`${facts.pay.amount} stated`);
    bits.push('still accepting applications');
    headline = `Live and open — ${bits.join(', ')}.`;
  }

  const score = Math.max(
    0,
    Math.min(100, 100 - blockers.length * 60 - warnings.length * 12 - (age != null && age > 90 ? 10 : 0))
  );

  return {
    verdict,
    headline,
    score,
    flags: shown.sort((a, b) => SEV[b.severity] - SEV[a.severity]),
  };
}
