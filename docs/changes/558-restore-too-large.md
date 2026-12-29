# 558. The restore screen says when a file is too large

- A 413 answer to a restore now reads "The file is larger than 50 MB", and any other answer without a message reads "Could not restore the file". Before, both read "Could not download the file".
- The screen names the 50 MB limit, which is the API's own.
- The web server limit that refused files over 1 MB comes from project-standards#1821 through the standards sync.
