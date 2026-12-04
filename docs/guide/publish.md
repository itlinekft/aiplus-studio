# Publish — draft, published, visible, live

The Studio separates four things, and the person's Claude is told the same:

| State | What it means | Who changes it |
|---|---|---|
| draft | a save in the Studio; the public site does not change | the Studio's save, or a tool that writes a draft |
| published | the draft replaces the page's published text | the person's publish button, or their yes to a two-phase call |
| visible | visitors can open the page, it enters the sitemap, and search engines may index it | the person's go-live button, or their yes |
| scheduled | a hidden page or article becomes visible at a set time (Budapest time, up to 366 days ahead) | the person's schedule button, or their yes |

On a hidden page, publishing stays hidden. A schedule makes the page visible with its published text: it never
publishes a draft. A live page cannot be scheduled, since it would disappear until then. Going live needs an SEO
title and description in every language and a menu item that points to the page, unless the page is marked a
campaign page.

## Two-phase calls

A tool or door operation that changes the live site is two-phase: called without `tervAzonosito` it returns a plan
and a warning and writes nothing; called again with the plan's `tervAzonosito`, after the person's explicit yes, it
applies the plan. A plan that went stale (the site changed in between) is refused with a fresh plan. The person can
press the Studio's own buttons instead.

## Where it is in the code

- The Studio pane's door: `src/lib/studio/ajto.ts`; `ELESRE_HATO_AJTO_METODUSOK` lists the operations that change the
  live site.
- Page saves and state changes: `src/lib/studio/lap-mentes.ts`; the plans: `src/lib/pages/lifecycle.ts`.
- The functions and their tools: [functions.md](functions.md#publish).

The site's go-live (the whole site, not one page) is in [setup.md](setup.md).
