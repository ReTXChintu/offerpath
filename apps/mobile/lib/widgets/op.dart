import 'package:flutter/material.dart';

import '../theme/theme.dart';

/// The phone's redesign building blocks (docs/design-system.md → Phone),
/// the Flutter twins of `@offerpath/ui`'s parts.

/// How a card is outlined: plain, focus (blue) or needs you (gold).
enum OpTone { plain, focus, needsYou }

/// A card: the surface, a 1 px line, 18 px corners.
class OpCard extends StatelessWidget {
  const OpCard({required this.child, this.tone = OpTone.plain, this.padding = const EdgeInsets.all(16), this.onTap, this.semanticLabel, super.key});

  final Widget child;
  final OpTone tone;
  final EdgeInsetsGeometry padding;
  final VoidCallback? onTap;
  final String? semanticLabel;

  @override
  Widget build(BuildContext context) {
    final c = OpColors.of(context);
    final line = switch (tone) {
      OpTone.plain => c.border,
      OpTone.focus => c.primary.withValues(alpha: 0.4),
      OpTone.needsYou => c.highlightBorder,
    };
    final radius = BorderRadius.circular(18);
    final body = Padding(padding: padding, child: child);
    return Semantics(
      label: semanticLabel,
      button: onTap != null,
      child: Material(
        color: c.surface,
        shape: RoundedRectangleBorder(borderRadius: radius, side: BorderSide(color: line)),
        clipBehavior: Clip.antiAlias,
        child: onTap == null ? body : InkWell(onTap: onTap, child: body),
      ),
    );
  }
}

/// A small caps label over a card ("INTERVIEW TODAY · 16:00"). Needs-you
/// labels use `needsYouText`: gold in dark, ink in light.
class Eyebrow extends StatelessWidget {
  const Eyebrow(this.text, {this.tone = OpTone.plain, this.color, super.key});

  final String text;
  final OpTone tone;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final c = OpColors.of(context);
    final fg = color ??
        switch (tone) {
          OpTone.plain => c.textMuted,
          OpTone.focus => c.link,
          OpTone.needsYou => c.needsYouText,
        };
    return Text(text.toUpperCase(), style: Theme.of(context).textTheme.labelSmall?.copyWith(color: fg, letterSpacing: 0.8));
  }
}

/// The phone's page header: a title, a line under or beside it, an action.
class PageHeader extends StatelessWidget {
  const PageHeader({required this.title, this.overline, this.trailing, this.action, super.key});

  final String title;

  /// Above the title ("Thu 24 Dec · 09:40").
  final String? overline;

  /// Beside the title, muted ("12 / 20 min · 9-day streak").
  final String? trailing;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final c = OpColors.of(context);
    final text = Theme.of(context).textTheme;
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (overline != null) Text(overline!, style: text.bodySmall),
                Semantics(header: true, child: Text(title, style: text.headlineSmall)),
              ],
            ),
          ),
          if (trailing != null) Flexible(child: Text(trailing!, textAlign: TextAlign.end, style: text.bodySmall?.copyWith(color: c.textSecondary))),
          if (action != null) ...[const SizedBox(width: 8), action!],
        ],
      ),
    );
  }
}

/// The square "Ask Offerpath" button in a page header (the sparkle).
class AskButton extends StatelessWidget {
  const AskButton({required this.onPressed, super.key});

  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) {
    final c = OpColors.of(context);
    return Tooltip(
      message: 'Ask Offerpath',
      child: Material(
        color: c.primarySubtle,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12), side: BorderSide(color: c.primary.withValues(alpha: 0.4))),
        child: InkWell(
          onTap: onPressed,
          customBorder: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
          child: SizedBox(
            width: touchTarget,
            height: touchTarget,
            child: Icon(Icons.auto_awesome, size: 20, color: c.primary, semanticLabel: 'Ask Offerpath'),
          ),
        ),
      ),
    );
  }
}

/// The gold button: only for what starts the user's own day ("Start my day").
class HighlightButton extends StatelessWidget {
  const HighlightButton({required this.label, required this.onPressed, this.icon, super.key});

  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    final c = OpColors.of(context);
    final style = FilledButton.styleFrom(
      backgroundColor: c.highlight,
      foregroundColor: c.onHighlight,
      minimumSize: const Size.fromHeight(50),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      textStyle: const TextStyle(fontFamily: fontUi, fontSize: 16, fontWeight: FontWeight.w700),
    );
    return icon == null ? FilledButton(style: style, onPressed: onPressed, child: Text(label)) : FilledButton.icon(style: style, onPressed: onPressed, icon: Icon(icon), label: Text(label));
  }
}

/// A thin progress bar (6 px).
class ProgressLine extends StatelessWidget {
  const ProgressLine(this.value, {this.color, super.key});

  final double value;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final c = OpColors.of(context);
    return ClipRRect(
      borderRadius: BorderRadius.circular(99),
      child: LinearProgressIndicator(value: value.clamp(0.0, 1.0), minHeight: 6, color: color ?? c.primary, backgroundColor: c.surface2),
    );
  }
}

/// "Step 3 of 6" as segments: done green, current blue, the rest grey.
class StepSegments extends StatelessWidget {
  const StepSegments({required this.total, required this.current, this.done = const {}, super.key});

  final int total;
  final int current;
  final Set<int> done;

  @override
  Widget build(BuildContext context) {
    final c = OpColors.of(context);
    return Semantics(
      label: 'Step ${current + 1} of $total',
      child: Row(
        children: [
          for (var i = 0; i < total; i++) ...[
            if (i > 0) const SizedBox(width: 4),
            Expanded(
              child: Container(
                height: 6,
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(99),
                  color: done.contains(i) ? c.success : (i == current ? c.primary : c.border),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// "7/10 Almost": a score with its word, never colour alone.
class ScoreChip extends StatelessWidget {
  const ScoreChip(this.score10, {super.key});

  final double score10;

  @override
  Widget build(BuildContext context) {
    final c = OpColors.of(context);
    final (fg, bg) = switch (scoreLevel(score10)) {
      ScoreLevel.strong => (c.success, c.successSubtle),
      ScoreLevel.almost => (c.warning, c.warningSubtle),
      ScoreLevel.missed => (c.error, c.errorSubtle),
    };
    final n = score10 == score10.roundToDouble() ? score10.toStringAsFixed(0) : score10.toStringAsFixed(1);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(999)),
      child: Text('$n/10 ${scoreWord(score10)}', style: TextStyle(fontFamily: fontUi, fontSize: 12, fontWeight: FontWeight.w700, color: fg)),
    );
  }
}

/// A gold count ("needs you") or a grey one.
class CountBadge extends StatelessWidget {
  const CountBadge(this.count, {this.needsYou = true, super.key});

  final int count;
  final bool needsYou;

  @override
  Widget build(BuildContext context) {
    final c = OpColors.of(context);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
      decoration: BoxDecoration(color: needsYou ? c.highlight : c.border, borderRadius: BorderRadius.circular(999)),
      child: Text(count > 99 ? '99+' : '$count', style: TextStyle(fontFamily: fontUi, fontSize: 11, fontWeight: FontWeight.w700, color: needsYou ? c.onHighlight : c.textPrimary)),
    );
  }
}

/// A number tile ("9 days" over "streak · 12/20 min").
class MetricTile extends StatelessWidget {
  const MetricTile({required this.value, required this.label, this.onTap, super.key});

  final String value;
  final String label;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return OpCard(
      onTap: onTap,
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(value, style: text.titleLarge?.copyWith(fontSize: 22)),
          Text(label, style: text.bodySmall),
        ],
      ),
    );
  }
}

/// A plain row in a list with a line under it (title, an end label).
class LineRow extends StatelessWidget {
  const LineRow({required this.title, this.end, this.subtitle, this.onTap, this.last = false, super.key});

  final String title;
  final Widget? end;
  final String? subtitle;
  final VoidCallback? onTap;
  final bool last;

  @override
  Widget build(BuildContext context) {
    final c = OpColors.of(context);
    final text = Theme.of(context).textTheme;
    return InkWell(
      onTap: onTap,
      child: Container(
        constraints: const BoxConstraints(minHeight: touchTarget),
        padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 4),
        decoration: BoxDecoration(border: last ? null : Border(bottom: BorderSide(color: c.border))),
        child: Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(title, style: text.bodyMedium?.copyWith(color: c.textPrimary, fontSize: 14)),
                  if (subtitle != null) Text(subtitle!, style: text.bodySmall),
                ],
              ),
            ),
            if (end != null) ...[const SizedBox(width: 8), end!],
          ],
        ),
      ),
    );
  }
}

/// A muted end label for [LineRow] ("read · 4 min").
class EndLabel extends StatelessWidget {
  const EndLabel(this.text, {this.color, super.key});

  final String text;
  final Color? color;

  @override
  Widget build(BuildContext context) => Text(text, style: Theme.of(context).textTheme.bodySmall?.copyWith(color: color));
}

/// Side padding for phone pages (16 px; docs/design-system.md: full width).
const pagePadding = EdgeInsets.fromLTRB(16, 20, 16, 24);
