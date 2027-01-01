// Given: interface Audit { void write(String line); }     it is slow

class Seats {
    private final Audit audit;
    private int free;
    private int booked;

    Seats(int seats, Audit audit) {
        this.free = seats;
        this.audit = audit;
    }

    synchronized boolean book(String name) {
        if (free == 0) return false;
        audit.write(name + " gets a seat");
        free--;
        booked++;
        return true;
    }

    synchronized int free() {
        return free;
    }

    synchronized int booked() {
        return booked;
    }
}
