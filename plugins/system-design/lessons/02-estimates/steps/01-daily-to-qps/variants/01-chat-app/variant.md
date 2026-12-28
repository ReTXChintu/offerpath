A chat app has **50 million** daily active users. Each user sends **40 messages** a day, and each message is read by **2 people** on average (reads = 2 × sends). A stored message is **200 bytes**. Peak traffic is **2 times** the average.

Fill `estimate` (plain numbers; within about 15% is fine):

- `writesPerSecond`: messages sent per second, on average;
- `readsPerSecond`: message reads per second, on average;
- `peakWritesPerSecond`;
- `readWriteRatio`;
- `storagePerYearTB`: message storage per year, in TB (1 TB = 10¹² bytes).
