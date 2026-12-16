#!/usr/bin/perl
# bounded.pl <seconds> <command> [argument...]: the command in a process group of its own,
# stopped with that whole group once the seconds have passed. Answers the command's own
# status, or 124 when it was stopped. run.sh puts a flow's `maestro test` under it
# (FLOW_DEADLINE): Maestro has waited on a driver that never answered, with nothing to end
# it. macOS has no `timeout`.
use strict;
use warnings;
use POSIX ();

my $limit = shift @ARGV;
die "usage: bounded.pl <seconds> <command> [argument...]\n"
  unless defined $limit && $limit =~ /^\d+$/ && $limit > 0 && @ARGV;

my $pid = fork();
die "bounded.pl: fork: $!\n" unless defined $pid;
if ($pid == 0) {
  POSIX::setpgid(0, 0);
  exec { $ARGV[0] } @ARGV or do { print STDERR "bounded.pl: $ARGV[0]: $!\n"; POSIX::_exit(127) };
}
# Both sides set the group, so it exists before the first signal can be sent to it.
POSIX::setpgid($pid, $pid);

sub stop {
  kill 'TERM', -$pid;
  for (1 .. 50) {
    return if waitpid($pid, POSIX::WNOHANG()) != 0;
    select(undef, undef, undef, 0.1);
  }
  kill 'KILL', -$pid;
  waitpid($pid, 0);
}
local $SIG{ALRM} = sub {
  stop();
  print STDERR "bounded.pl: stopped after $limit s: @ARGV\n";
  exit 124;
};
# Whoever stops this stops the command too.
for my $name (qw(INT TERM HUP)) {
  $SIG{$name} = sub { stop(); exit 130 };
}
alarm $limit;
waitpid($pid, 0);
my $status = $?;
alarm 0;
# A child of the command may outlive it and hold the device: the group goes with it.
kill 'KILL', -$pid;
exit(($status & 127) ? 128 + ($status & 127) : $status >> 8);
