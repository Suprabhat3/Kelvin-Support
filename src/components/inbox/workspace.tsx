"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDownWideNarrow, Check, Inbox, Menu, PanelLeft, Search, SearchX, SlidersHorizontal, X } from "lucide-react";
import { Dialog, Popover } from "radix-ui";
import { Button } from "@/components/ui/button";
import type { Mail } from "@/server/db/inbox";
import type { Insights } from "@/server/ai/insights";
import { statuses } from "@/core/review";
import { useReviews, type InitialReviews } from "./use-reviews";
import { Navigation } from "./navigation";
import { Operations } from "./operations";
import { Detail } from "./detail";
import { clock, filterInbox, initialFilters, priorities, queues, routes, teams, type Queue } from "./queue";

type Filters = typeof initialFilters;
const sorts = { priority: "Priority", oldest: "Oldest first", newest: "Newest first" };

function FiltersMenu({ filters, change }: { filters: Filters; change: (patch: Partial<Filters>) => void }) {
  const active = filters.priority || filters.route || filters.review;
  return <Popover.Root>
    <Popover.Trigger asChild>
      <Button variant="ghost" size="icon" aria-label="Filter messages" title="Filter messages"
        className={active ? "bg-selected text-accent" : ""}><SlidersHorizontal size={17}/></Button>
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Content align="end" sideOffset={6} collisionPadding={12} className="popup filters" aria-label="Filter messages">
        <div className="flex items-center justify-between">
          <strong>Filters</strong>
          <button className="text-accent" onClick={() => change({ priority: "", route: "", review: "" })}>Reset</button>
        </div>
        <label>Priority
          <select value={filters.priority} onChange={(e) => change({ priority: e.target.value })}>
            <option value="">All priorities</option>
            {Object.entries(priorities).map(([id, name]) => <option key={id} value={id}>{id} · {name}</option>)}
          </select>
        </label>
        <label>Route
          <select value={filters.route} onChange={(e) => change({ route: e.target.value })}>
            <option value="">All routes</option>
            {Object.entries(routes).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label>Review state
          <select value={filters.review} onChange={(e) => change({ review: e.target.value })}>
            <option value="">All states</option>
            {Object.entries(statuses).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <Popover.Close asChild><Button>Done</Button></Popover.Close>
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
}

export function Workspace({ inbox: baseline, initial, insights }: { inbox: Mail[]; initial: InitialReviews; insights: Insights }) {
  const { inbox, save, reset, preview } = useReviews(baseline, initial);
  const [operations, setOperations] = useState(false);
  const [filters, setFilters] = useState(initialFilters);
  const [selected, setSelected] = useState("");
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const rows = filterInbox(inbox, filters);
  const index = Math.max(0, rows.findIndex((m) => m.id === selected));
  const current = rows[index];
  const heading = filters.team ? teams[filters.team as Mail["owner"]] : queues[filters.queue];

  function change(patch: Partial<Filters>) {
    setFilters((old) => ({ ...old, ...patch }));
    setSelected("");
    setOpen(false);
    list.current?.scrollTo(0, 0);
  }

  function choose(queue: Queue, team: string) {
    setOperations(false);
    change({ ...initialFilters, queue, team, sort: filters.sort });
    setDrawer(false);
  }

  function select(id: string) {
    if (!rows.some((m) => m.id === id)) change(initialFilters);
    setSelected(id);
    setOpen(true);
    if (window.matchMedia("(max-width: 760px)").matches) {
      requestAnimationFrame(() => document.getElementById("back-to-list")?.focus());
    }
  }

  function back() {
    setOpen(false);
    requestAnimationFrame(() => list.current?.querySelector<HTMLButtonElement>('[aria-current="true"]')?.focus());
  }

  useEffect(() => {
    list.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
  }, [current?.id, open, operations]);

  useEffect(() => {
    if (operations) return;
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || document.querySelector('[role="dialog"]')) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === "/") {
        e.preventDefault();
        setOpen(false);
        requestAnimationFrame(() => search.current?.focus());
      } else if (e.key === "Escape" && open) {
        back();
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const row = rows[index + (e.key === "ArrowDown" ? 1 : -1)];
        if (row) {
          setSelected(row.id);
          if (list.current?.contains(document.activeElement)) {
            requestAnimationFrame(() => list.current?.querySelector<HTMLButtonElement>('[aria-current="true"]')?.focus());
          }
        }
      } else if (e.key === "Enter" && current && e.target === document.body) {
        setOpen(true);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rows, index, open, current, operations]);

  const nav = {
    inbox, queue: filters.queue, team: filters.team, choose, operations,
    showOperations: () => { setDrawer(false); setOperations(true); },
    reset: async () => {
      await reset();
      choose("all", "");
    },
  };
  const menu = <>
    <Dialog.Root open={drawer} onOpenChange={setDrawer}>
      <Dialog.Trigger asChild>
        <Button variant="ghost" size="icon" aria-label="Open navigation" className="drawer-toggle"><Menu size={19}/></Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay"/>
        <Dialog.Content className="drawer" aria-describedby={undefined}>
          <Dialog.Title className="sr-only">Inbox navigation</Dialog.Title>
          <Navigation {...nav} close={() => setDrawer(false)} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
    {collapsed && <Button size="icon" variant="ghost" aria-label="Open sidebar" className="expand" onClick={() => setCollapsed(false)}><PanelLeft size={17}/></Button>}
  </>;
  return (
    <main className={`workspace ${collapsed ? "collapsed" : ""} ${open && current ? "reading" : ""}`}>
      <aside><Navigation {...nav} close={() => setCollapsed(true)} /></aside>
      {operations ? <Operations inbox={inbox} preview={preview} menu={menu}
        back={() => setOperations(false)}
        queue={queue => choose(queue, "")}
        inspect={id => { setOperations(false); select(id); }}/> : <>
      <section className="queue" aria-label="Message queue">
        <div className="queue-head">
          <div className="flex items-center gap-2">
            {menu}
            <h1 className="truncate">{heading}</h1>
            <span className="count" aria-live="polite">{rows.length}</span>
            <div className="ml-auto flex">
              <Popover.Root>
                <Popover.Trigger asChild>
                  <Button variant="ghost" size="icon" title="Sort messages" aria-label="Sort messages"><ArrowDownWideNarrow size={18}/></Button>
                </Popover.Trigger>
                <Popover.Portal>
                  <Popover.Content className="popup" align="end" aria-label="Sort messages" sideOffset={6}>
                    <p className="p-2 text-xs text-muted">Sort by</p>
                    {Object.entries(sorts).map(([value, text]) =>
                      <Popover.Close asChild key={value}><button onClick={() => change({ sort: value })}>
                        {text}{filters.sort === value && <Check size={15}/>}
                      </button></Popover.Close>)}
                  </Popover.Content>
                </Popover.Portal>
              </Popover.Root>
              <FiltersMenu filters={filters} change={change}/>
            </div>
          </div>
          <div className="search">
            <Search size={16}/>
            <input ref={search} placeholder="Search messages or ticket ID" aria-label="Search inbox"
              value={filters.query} onChange={(e) => change({ query: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === "Escape") { change({ query: "" }); search.current?.blur(); }
                if (e.key === "Enter" && current) { search.current?.blur(); select(current.id); }
              }}/>
            {filters.query ? <button aria-label="Clear search" onClick={() => change({ query: "" })}><X size={16}/></button> : <kbd>/</kbd>}
          </div>
          {(filters.priority || filters.route || filters.review || filters.sort !== "priority") &&
            <button className="mt-3 flex items-center gap-2 text-xs text-accent" onClick={() => change({ route: "", priority: "", review: "", sort: "priority" })}>
              {[priorities[filters.priority as Mail["priority"]], routes[filters.route as Mail["route"]],
                statuses[filters.review as keyof typeof statuses],
                filters.sort !== "priority" && sorts[filters.sort as keyof typeof sorts]].filter(Boolean).join(" · ")} <X size={14}/> Reset
            </button>}
        </div>
        <div className="mail-list" ref={list}>
          {rows.map((m) =>
            <button key={m.id} aria-current={current.id === m.id} onClick={() => select(m.id)}>
              <span className="mail-meta">
                <span className="priority" data-priority={m.priority}>{priorities[m.priority]}</span>
                <span className="truncate">{teams[m.owner]}</span>
                <time className="ml-auto">{clock(m.received)}</time>
              </span>
              <strong className="truncate">{m.subject || "(No subject)"}</strong>
              <span className="preview truncate">{m.events.length > 0 &&
                <span className="mr-2 font-semibold text-accent">{statuses[m.review.status]}</span>}{m.body}</span>
            </button>)}
          {!rows.length && <div className="empty">
            <SearchX size={26}/><strong>No matching messages</strong>
            <Button variant="outline" onClick={() => change(initialFilters)}>Reset all filters</Button>
          </div>}
        </div>
      </section>
      {current ? <Detail mail={current} insight={insights[current.id]} inbox={inbox} rows={rows} index={index} select={select} back={back} save={save}/> :
        <div className="empty no-selection"><Inbox size={32}/>No message selected</div>}
      </>}
    </main>
  );
}
