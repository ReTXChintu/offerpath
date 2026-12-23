import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:offerpath_mobile/learn/live/realtime_client.dart';
import 'package:offerpath_mobile/models/live_practice.dart';

void main() {
  late List<LiveCard> finished;
  late List<String> errors;
  late LiveConversation conv;

  setUp(() {
    finished = [];
    errors = [];
    conv = LiveConversation(
      onChanged: () {},
      onFinished: finished.add,
      onError: (message, code) => errors.add('$code: $message'),
      transcriptWait: const Duration(milliseconds: 20),
    );
  });
  tearDown(() => conv.dispose());

  void send(Map<String, Object?> event) => conv.handle(jsonEncode(event));

  test(
    'beta event names work the same: item.created, text.delta, text.done',
    () {
      send({
        'type': 'conversation.item.created',
        'item': {
          'id': 'item_9',
          'type': 'message',
          'role': 'user',
          'content': [
            {'type': 'input_audio', 'transcript': null},
          ],
        },
      });
      send({
        'type': 'conversation.item.input_audio_transcription.completed',
        'item_id': 'item_9',
        'transcript': ' What is Docker? ',
      });
      conv.expectAnswer('q1', [conv.turn('item_9')!]);
      send({
        'type': 'response.created',
        'response': {
          'id': 'r1',
          'metadata': {answerRequestKey: 'q1'},
        },
      });
      send({'type': 'response.text.delta', 'response_id': 'r1', 'delta': 'A '});
      send({
        'type': 'response.text.delta',
        'response_id': 'r1',
        'delta': 'container tool.',
      });
      send({
        'type': 'response.text.done',
        'response_id': 'r1',
        'text': 'A container tool.',
      });
      expect(finished.single.question, 'What is Docker?');
      expect(finished.single.answer, 'A container tool.');
    },
  );

  test('a GA user item added after the commit is the same turn', () {
    send({'type': 'input_audio_buffer.committed', 'item_id': 'item_1'});
    send({
      'type': 'conversation.item.added',
      'item': {
        'id': 'item_1',
        'role': 'user',
        'content': [
          {'type': 'input_audio'},
        ],
      },
    });
    conv.expectAnswer('q1', [conv.turn('item_1')!]);
    send({
      'type': 'response.created',
      'response': {'id': 'r1'},
    });
    send({
      'type': 'response.output_text.delta',
      'response_id': 'r1',
      'delta': 'Yes.',
    });
    expect(conv.visibleCards.single.turns, hasLength(1));
  });

  test('a markdown list that starts with "-" still shows', () {
    send({
      'type': 'response.created',
      'response': {'id': 'r1'},
    });
    send({
      'type': 'response.output_text.delta',
      'response_id': 'r1',
      'delta': '-',
    });
    expect(conv.visibleCards, isEmpty);
    send({
      'type': 'response.output_text.delta',
      'response_id': 'r1',
      'delta': ' First point',
    });
    expect(conv.visibleCards.single.answer, '- First point');
  });

  test('response.done carries the text when no delta did', () {
    send({'type': 'input_audio_buffer.committed', 'item_id': 'item_1'});
    send({
      'type': 'conversation.item.input_audio_transcription.completed',
      'item_id': 'item_1',
      'transcript': 'Why Rust?',
    });
    send({
      'type': 'response.created',
      'response': {'id': 'r1'},
    });
    send({
      'type': 'response.done',
      'response': {
        'id': 'r1',
        'status': 'completed',
        'output': [
          {
            'type': 'message',
            'content': [
              {'type': 'output_text', 'text': 'Memory safety.'},
            ],
          },
        ],
      },
    });
    expect(finished.single.answer, 'Memory safety.');
  });

  test("a failed response reports OpenAI's message", () {
    send({
      'type': 'response.created',
      'response': {'id': 'r1'},
    });
    send({
      'type': 'response.done',
      'response': {
        'id': 'r1',
        'status': 'failed',
        'status_details': {
          'error': {'code': 'rate_limit_exceeded', 'message': 'Slow down.'},
        },
      },
    });
    expect(errors, ['rate_limit_exceeded: Slow down.']);
    expect(conv.cards, isEmpty);
  });

  test('two turns answered together make one question', () {
    send({'type': 'input_audio_buffer.committed', 'item_id': 'a'});
    send({'type': 'input_audio_buffer.committed', 'item_id': 'b'});
    send({
      'type': 'conversation.item.input_audio_transcription.completed',
      'item_id': 'a',
      'transcript': 'Two questions.',
    });
    send({
      'type': 'conversation.item.input_audio_transcription.completed',
      'item_id': 'b',
      'transcript': 'What is SQL?',
    });
    conv.expectAnswer('q1', [conv.turn('a')!, conv.turn('b')!]);
    send({
      'type': 'response.created',
      'response': {'id': 'r1'},
    });
    send({
      'type': 'response.output_text.delta',
      'response_id': 'r1',
      'delta': 'A query language.',
    });
    send({
      'type': 'response.done',
      'response': {'id': 'r1', 'status': 'completed'},
    });
    expect(finished.single.question, 'Two questions. What is SQL?');
  });

  test('the level of PCM16 audio', () {
    expect(pcmLevel(const []), 0);
    expect(pcmLevel(List.filled(200, 0)), 0);
    // Full scale: 0x7fff little-endian.
    final loud = [
      for (var i = 0; i < 100; i++) ...[0xff, 0x7f],
    ];
    expect(pcmLevel(loud), closeTo(1, 0.01));
    expect(realtimeChunkBytes, 4800);
  });

  test('the events the phone sends', () {
    expect(appendAudioEvent([1, 2, 3]), {
      'type': 'input_audio_buffer.append',
      'audio': 'AQID',
    });
    expect(cancelResponseEvent('resp_1'), {
      'type': 'response.cancel',
      'response_id': 'resp_1',
    });
    expect(isNotAQuestion(' - '), isTrue);
    expect(isNotAQuestion(''), isTrue);
    expect(isNotAQuestion('-1 is negative'), isFalse);
    expect(AnswerFor.values, hasLength(2));
  });

  group('with speaker checks', () {
    late LiveConversation checked;

    setUp(() {
      checked = LiveConversation(
        onChanged: () {},
        onFinished: finished.add,
        onError: (message, code) => errors.add(message),
        checksSpeakers: true,
        transcriptWait: const Duration(milliseconds: 20),
      );
    });
    tearDown(() => checked.dispose());

    void hear(Map<String, Object?> event) => checked.handle(jsonEncode(event));

    test('a turn has no role until it is set; the interviewee is never part of a question', () {
      hear({'type': 'input_audio_buffer.committed', 'item_id': 'me'});
      expect(checked.turn('me')!.role, isNull);
      hear({'type': 'input_audio_buffer.committed', 'item_id': 'them'});
      checked.setRole('me', LiveRole.interviewee, LiveTurnReason.voice);
      checked.setRole('them', LiveRole.interviewer, LiveTurnReason.voice);
      hear({
        'type': 'conversation.item.input_audio_transcription.completed',
        'item_id': 'me',
        'transcript': 'Hmm.',
      });
      hear({
        'type': 'conversation.item.input_audio_transcription.completed',
        'item_id': 'them',
        'transcript': 'What is Kafka?',
      });
      checked.expectAnswer('q1', [checked.turn('them')!]);
      hear({'type': 'response.created', 'response': {'id': 'r1'}});
      hear({'type': 'response.output_text.delta', 'response_id': 'r1', 'delta': 'A log.'});
      hear({'type': 'response.done', 'response': {'id': 'r1', 'status': 'completed'}});
      expect(finished.single.question, 'What is Kafka?');
      expect(checked.transcript.map((t) => t.role), [
        LiveRole.interviewee,
        LiveRole.interviewer,
      ]);
    });

    test('an answer asked for takes exactly its turns, in order', () {
      hear({'type': 'input_audio_buffer.committed', 'item_id': 'a'});
      hear({'type': 'input_audio_buffer.committed', 'item_id': 'b'});
      checked.setRole('a', LiveRole.interviewer, LiveTurnReason.voice);
      checked.setRole('b', LiveRole.interviewer, LiveTurnReason.voice);
      checked.expectAnswer('q1', [checked.turn('a')!]);
      checked.expectAnswer('q2', [checked.turn('b')!]);
      hear({'type': 'response.created', 'response': {'id': 'r1'}});
      hear({'type': 'response.created', 'response': {'id': 'r2'}});
      expect(checked.cards.map((c) => c.turns.single.itemId), ['a', 'b']);
      expect(checked.withdrawExpected('q1'), isEmpty);
    });

    test('a response finds its turns by its metadata, whatever the order', () {
      hear({'type': 'input_audio_buffer.committed', 'item_id': 'a'});
      hear({'type': 'input_audio_buffer.committed', 'item_id': 'b'});
      checked.expectAnswer('q1', [checked.turn('a')!]);
      checked.expectAnswer('q2', [checked.turn('b')!]);
      hear({
        'type': 'response.created',
        'response': {
          'id': 'r2',
          'metadata': {answerRequestKey: 'q2'},
        },
      });
      expect(checked.cards.single.turns.single.itemId, 'b');
      // A response nobody asked for answers no turn.
      hear({
        'type': 'response.created',
        'response': {
          'id': 'rx',
          'metadata': {answerRequestKey: 'other'},
        },
      });
      expect(checked.cards.last.turns, isEmpty);
      expect(checked.withdrawExpected('q1').single.itemId, 'a');
    });

    test('a late transcript of a finished card is reported', () async {
      final changed = <LiveCard>[];
      final conv2 = LiveConversation(
        onChanged: () {},
        onFinished: finished.add,
        onError: (message, code) {},
        onQuestionChanged: changed.add,
        checksSpeakers: true,
        transcriptWait: const Duration(milliseconds: 10),
      );
      addTearDown(conv2.dispose);
      conv2.handle(jsonEncode({'type': 'input_audio_buffer.committed', 'item_id': 'a'}));
      conv2.expectAnswer('q1', [conv2.turn('a')!]);
      conv2.handle(jsonEncode({'type': 'response.created', 'response': {'id': 'r1'}}));
      conv2.handle(jsonEncode({'type': 'response.output_text.delta', 'response_id': 'r1', 'delta': 'An answer.'}));
      conv2.handle(jsonEncode({'type': 'response.done', 'response': {'id': 'r1', 'status': 'completed'}}));
      await Future<void>.delayed(const Duration(milliseconds: 30));
      expect(finished.single.question, isEmpty);
      conv2.handle(jsonEncode({
        'type': 'conversation.item.input_audio_transcription.completed',
        'item_id': 'a',
        'transcript': 'What is a mutex?',
      }));
      expect(changed.single.question, 'What is a mutex?');
    });

    test('whenTranscribed waits for the words, or gives up', () async {
      hear({'type': 'input_audio_buffer.committed', 'item_id': 'a'});
      final turn = checked.turn('a')!;
      var done = false;
      unawaited(
        checked
            .whenTranscribed([turn], const Duration(seconds: 5))
            .then((_) => done = true),
      );
      await Future<void>.delayed(Duration.zero);
      expect(done, isFalse);
      hear({
        'type': 'conversation.item.input_audio_transcription.completed',
        'item_id': 'a',
        'transcript': 'Okay.',
      });
      await Future<void>.delayed(Duration.zero);
      expect(done, isTrue);

      hear({'type': 'input_audio_buffer.committed', 'item_id': 'b'});
      final start = DateTime.now();
      await checked.whenTranscribed([
        checked.turn('b')!,
      ], const Duration(milliseconds: 20));
      expect(
        DateTime.now().difference(start).inMilliseconds,
        greaterThanOrEqualTo(15),
      );
    });

    test('a card whose turns are all the user\'s is hidden; filler is unanswered', () {
      hear({'type': 'input_audio_buffer.committed', 'item_id': 'a'});
      checked.setRole('a', LiveRole.interviewer, LiveTurnReason.voice, score: 0.2, setScores: true);
      checked.expectAnswer('q1', [checked.turn('a')!]);
      hear({'type': 'response.created', 'response': {'id': 'r1'}});
      hear({'type': 'response.output_text.delta', 'response_id': 'r1', 'delta': 'Answer.'});
      expect(checked.visibleCards, hasLength(1));
      checked.setRole('a', LiveRole.interviewee, LiveTurnReason.corrected);
      expect(checked.cards.single.hidden, isTrue);
      expect(checked.visibleCards, isEmpty);
      expect(checked.turn('a')!.score, 0.2);

      hear({'type': 'input_audio_buffer.committed', 'item_id': 'f'});
      checked.setRole('f', null, LiveTurnReason.filler);
      expect(checked.turn('f')!.unanswered, isTrue);
    });

    test('a typed question is always the interviewer\'s', () {
      expect(checked.addTyped('Why?').role, LiveRole.interviewer);
      expect(checked.addTyped('Why?').reason, LiveTurnReason.typed);
      // Not a spoken line.
      expect(checked.transcript, isEmpty);
    });
  });

  group('answering the turn, not the conversation', () {
    test('response.create is out of band, with item references and metadata', () {
      expect(
        answerRequestEvent('a1', const [
          AnswerInput.item('item_7'),
          AnswerInput.text('Why Go?'),
        ], 'Earlier...'),
        {
          'type': 'response.create',
          'response': {
            'conversation': 'none',
            'output_modalities': ['text'],
            'metadata': {'offerpath_request': 'a1'},
            'input': [
              {
                'type': 'message',
                'role': 'system',
                'content': [
                  {'type': 'input_text', 'text': 'Earlier...'},
                ],
              },
              {'type': 'item_reference', 'id': 'item_7'},
              {
                'type': 'message',
                'role': 'user',
                'content': [
                  {'type': 'input_text', 'text': 'Why Go?'},
                ],
              },
            ],
          },
        },
      );
      final bare = answerRequestEvent('a2', const [AnswerInput.item('x')]);
      expect((bare['response'] as Map)['input'], [
        {'type': 'item_reference', 'id': 'x'},
      ]);
    });

    test('the context note holds the last three answers', () {
      expect(answerContext(const []), isNull);
      final note = answerContext([
        for (var i = 1; i <= 4; i++) (question: 'Q$i?', answer: 'A$i.'),
        (question: '', answer: 'skipped'),
      ])!;
      expect(note, isNot(contains('Q1?')));
      expect(note, contains('Q: Q2?\nA: A2.'));
      expect(note, contains('Q: Q4?\nA: A4.'));
      expect(note, isNot(contains('skipped')));
      expect(note, contains("Answer only the interviewer's turn that follows."));
      final long = answerContext([(question: 'Q?', answer: 'x' * 900)])!;
      expect(long, contains('x' * 500));
      expect(long, isNot(contains('x' * 501)));
    });
  });
}
