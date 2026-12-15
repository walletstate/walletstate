// Generated from server-encoded probe values by WebClientGen. Do not edit.
import type { RemoveProbeError, GetProbeDetailsError } from './errors';
import type { Probe, ProbeDetails } from './model';

type Wire<T> = T extends { readonly __brand: string }
  ? string
  : T extends readonly (infer U)[]
    ? readonly Wire<U>[]
    : T extends object
      ? { [K in keyof T]: Wire<T[K]> }
      : T;

export const probe = {"id":"118079435134992384","name":"even"} satisfies Wire<Probe>;

export const details = {"id":"118079435134992384","owner":"7","tags":["a","b"],"counts":{"x":1},"color":"Green","shape":{"Circle":{"radius":3}},"mark":{"kind":"Plain"},"created":"2026-11-23T10:00:00Z"} satisfies Wire<ProbeDetails>;

export const detailsWithoutOwner = {"id":"118079435134992384","owner":null,"tags":[],"counts":{},"color":"Red","shape":{"Square":{"side":2}},"mark":{"kind":"Plain"},"created":"2026-11-23T10:00:00Z"} satisfies Wire<ProbeDetails>;

export const notFound = {"error":"ProbeNotFound","message":"Probe 118079435134992384 not found","details":{"id":"118079435134992384"}} satisfies Wire<GetProbeDetailsError>;

export const ownedByOther = {"error":"ProbeOwnedByOther","message":"Probe belongs to user 7","details":{"owner":"7"}} satisfies Wire<RemoveProbeError>;

export const locked = {"error":"ProbeLocked","message":"Probe is locked","details":{}} satisfies Wire<RemoveProbeError>;
