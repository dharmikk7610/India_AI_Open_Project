package com.tomato.infrastructure;

import org.springframework.amqp.core.Binding;
import org.springframework.amqp.core.BindingBuilder;
import org.springframework.amqp.core.Declarables;
import org.springframework.amqp.core.DirectExchange;
import org.springframework.amqp.core.Queue;
import org.springframework.amqp.core.QueueBuilder;
import org.springframework.amqp.core.TopicExchange;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class RabbitConfig {
    public static final String EVENTS = "tomato.events";
    public static final String DLX = "tomato.dlx";
    public static final String DISPATCH_QUEUE = "tomato.dispatch";
    public static final String DISPATCH_DLQ = "tomato.dispatch.dlq";
    public static final String NOTIFY_QUEUE = "tomato.notifications";
    public static final String NOTIFY_DLQ = "tomato.notifications.dlq";

    /** Routing keys. */
    public static final String ORDER_READY = "dispatch.order-ready";
    public static final String DISPATCH_RETRY = "dispatch.retry";
    public static final String OFFER_TIMEOUT = "dispatch.offer-timeout";
    public static final String NOTIFY = "notify.message";

    @Bean
    Declarables topology() {
        TopicExchange events = new TopicExchange(EVENTS);
        DirectExchange dlx = new DirectExchange(DLX);
        Queue dispatch = withDlq(DISPATCH_QUEUE, DISPATCH_DLQ);
        Queue notify = withDlq(NOTIFY_QUEUE, NOTIFY_DLQ);
        Queue dispatchDlq = QueueBuilder.durable(DISPATCH_DLQ).build();
        Queue notifyDlq = QueueBuilder.durable(NOTIFY_DLQ).build();
        Binding b1 = BindingBuilder.bind(dispatch).to(events).with("dispatch.*");
        Binding b2 = BindingBuilder.bind(notify).to(events).with("notify.*");
        Binding b3 = BindingBuilder.bind(dispatchDlq).to(dlx).with(DISPATCH_DLQ);
        Binding b4 = BindingBuilder.bind(notifyDlq).to(dlx).with(NOTIFY_DLQ);
        return new Declarables(events, dlx, dispatch, notify, dispatchDlq, notifyDlq, b1, b2, b3, b4);
    }

    private static Queue withDlq(String name, String dlq) {
        return QueueBuilder.durable(name).deadLetterExchange(DLX).deadLetterRoutingKey(dlq).build();
    }
}
