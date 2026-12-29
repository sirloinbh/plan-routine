# OWNER_USER_ID in the setup files (#523)

## Purpose

The API does not start without `OWNER_USER_ID` when the database role skips row-level security, as the compose role does. No setup file said so: `compose.yaml` passed an empty value, so a new install got an api container that restarted forever and a web container that never started.

## Changes

- `compose.yaml`: `OWNER_USER_ID` is required. Any compose command without it stops with the reason.
- `.env.example`: `OWNER_USER_ID` with where to read the id, and the optional `ME_SUMMARY_TOKEN`. Neither has an SSM parameter, so there is no `@ssm` tag (`@required` works only together with one).
- `README.md`: the Run steps name the value, and no longer say the API is healthy before the migrations.

## Effect on the server

A server whose API runs already has the value: without it the API has refused to start since #399. A first deploy with no `.env` now stops at the first compose command with this message; the script that writes that file is managed (sirloinbh/project-standards#1906).

## Checks

- `docker compose config`: fails with the message when the value is missing and when it is empty (a fresh copy of `.env.example`), passes with a value.
- CI builds the images with `docker build`, not compose, so it does not need the value.
