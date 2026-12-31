import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicReference;
import lab.*;

class Checks {
    /** Runs all of it at the same moment, on a thread each; false when they aren't done after 3 seconds. */
    private static boolean together(AtomicReference<Throwable> failed, Runnable... work) throws Exception {
        CountDownLatch go = new CountDownLatch(1);
        List<Thread> threads = new ArrayList<>();
        for (Runnable w : work) {
            Thread t = new Thread(() -> {
                try {
                    go.await();
                    w.run();
                } catch (Throwable e) {
                    failed.compareAndSet(null, e);
                }
            });
            t.setDaemon(true);
            t.start();
            threads.add(t);
        }
        go.countDown();
        long until = System.currentTimeMillis() + 3000;
        for (Thread t : threads) {
            t.join(Math.max(1, until - System.currentTimeMillis()));
            if (t.isAlive()) return false;
        }
        return true;
    }

    @Check("A single transfer moves the money")
    void one() {
        Account asha = new Account(1, 100), ravi = new Account(2, 50);
        Transfers.transfer(asha, ravi, 30);
        Transfers.transfer(ravi, asha, 5);
        Expect.equal(75, asha.balance(), "balance of account 1");
        Expect.equal(75, ravi.balance(), "balance of account 2");
    }

    @Check("Both send to each other at the same moment, and nobody hangs")
    void crossing() throws Exception {
        Account asha = new Account(1, 1000), ravi = new Account(2, 1000);
        AtomicReference<Throwable> failed = new AtomicReference<>();
        boolean done = together(failed,
                () -> { for (int i = 0; i < 10; i++) Transfers.transfer(asha, ravi, 10); },
                () -> { for (int i = 0; i < 10; i++) Transfers.transfer(ravi, asha, 20); });
        Expect.that(done, "Deadlock: after 3 seconds both threads still wait. One holds account 1 and wants account 2, the other holds account 2 and wants account 1.");
        Expect.equal(null, failed.get(), "an exception in one of the threads");
        Expect.equal(1100, asha.balance(), "balance of account 1");
        Expect.equal(900, ravi.balance(), "balance of account 2");
    }

    @Check("The account with the lower id is locked first, whoever sends")
    void order() throws Exception {
        Account low = new Account(1, 100), high = new Account(2, 100);
        for (boolean up : new boolean[] {true, false}) {
            Thread t = new Thread(() -> Transfers.transfer(up ? low : high, up ? high : low, 1));
            t.setDaemon(true);
            boolean highIsFree;
            synchronized (low) {
                t.start();
                for (int i = 0; i < 200 && t.getState() != Thread.State.BLOCKED && t.isAlive(); i++) Thread.sleep(5);
                Expect.that(t.isAlive(), "A transfer ran although somebody else held the lock of account 1.");
                Thread other = new Thread(() -> {
                    synchronized (high) {
                        high.balance();
                    }
                });
                other.setDaemon(true);
                other.start();
                other.join(500);
                highIsFree = !other.isAlive();
            }
            t.join(2000);
            Expect.that(highIsFree, "While account 1 was locked by somebody else, a transfer from account " + (up ? "1 to 2" : "2 to 1")
                    + " already held account 2. That is the other order than in the rest of the application.");
        }
    }

    @Check("Nobody ever sees the money in neither account")
    void inFlight() throws Exception {
        Account a = new Account(1, 500), b = new Account(2, 500);
        AtomicReference<Throwable> failed = new AtomicReference<>();
        boolean done = together(failed,
                () -> { for (int i = 0; i < 20; i++) Transfers.transfer(a, b, 10); },
                () -> {
                    for (int i = 0; i < 60; i++) {
                        int total;
                        synchronized (a) {
                            synchronized (b) {
                                total = a.balance() + b.balance();
                            }
                        }
                        Expect.equal(1000, total, "the sum of both accounts, read under both locks during a transfer");
                        Thread.onSpinWait();
                        try {
                            Thread.sleep(1);
                        } catch (InterruptedException e) {
                            return;
                        }
                    }
                });
        Expect.that(done, "Deadlock: the transfer and a reader that locks account 1 and then account 2 wait for each other.");
        if (failed.get() instanceof CheckFailed f) throw f;
        Expect.equal(null, failed.get(), "an exception in one of the threads");
    }

    @Check("Not enough money: an exception, and nothing changed")
    void poor() {
        Account a = new Account(7, 10), b = new Account(3, 0);
        Expect.throwsA(IllegalStateException.class, () -> Transfers.transfer(a, b, 11), "a transfer of 11 from an account with 10");
        Expect.equal(10, a.balance(), "balance of the sender");
        Expect.equal(0, b.balance(), "balance of the receiver");
    }
}
