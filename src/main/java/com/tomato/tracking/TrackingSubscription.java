package com.tomato.tracking;

import java.io.IOException;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.atomic.AtomicBoolean;
import org.springframework.http.MediaType;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/** One client connection. A virtual thread does the writing, so a slow client delays nobody else. */
class TrackingSubscription {
    private record Event(String name, String id, Object data) {}

    private static final Event FINISH = new Event("finish", null, null);

    private final SseEmitter emitter;
    private final BlockingQueue<Event> queue = new ArrayBlockingQueue<>(256);
    private final AtomicBoolean closed = new AtomicBoolean();
    private volatile Thread writer;

    TrackingSubscription(SseEmitter emitter) {
        this.emitter = emitter;
    }

    void start(Runnable onClose) {
        emitter.onCompletion(this::close);
        emitter.onTimeout(this::close);
        emitter.onError(e -> close());
        writer = Thread.ofVirtual().name("sse-writer").start(() -> {
            try {
                write();
            } finally {
                closed.set(true);
                onClose.run();
            }
        });
    }

    void send(String name, String id, Object data) {
        enqueue(new Event(name, id, data));
    }

    /** Delivers everything queued, then ends the stream. */
    void finish() {
        enqueue(FINISH);
    }

    private void enqueue(Event event) {
        if (!closed.get() && !queue.offer(event)) {
            // The client is hopelessly behind. Dropping it makes it reconnect and get a fresh snapshot.
            close();
            emitter.complete();
        }
    }

    void close() {
        if (closed.compareAndSet(false, true) && writer != null) {
            writer.interrupt();
        }
    }

    private void write() {
        try {
            while (!closed.get()) {
                Event e = queue.take();
                if (e == FINISH) {
                    emitter.complete();
                    return;
                }
                SseEmitter.SseEventBuilder out = SseEmitter.event().name(e.name());
                if (e.id() != null) {
                    out.id(e.id());
                }
                emitter.send(out.data(e.data(), MediaType.APPLICATION_JSON));
            }
        } catch (IOException | IllegalStateException e) {
            emitter.completeWithError(e); // client went away
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
