import 'package:flutter/material.dart';

import '../models/interview_prep.dart' show prepErrorMessage;
import '../services/api_client.dart';
import 'concept_page.dart';
import 'ui.dart';

/// "Read in depth" on the phone: a technology's concepts in Learn, in order;
/// each opens its full concept page. A technology Learn has just added has no
/// concepts until the laptop's Claude writes them.
class TechnologyConceptsPage extends StatefulWidget {
  const TechnologyConceptsPage({required this.api, required this.technologyId, required this.name, super.key});

  final ApiClient api;
  final String technologyId;
  final String name;

  @override
  State<TechnologyConceptsPage> createState() => _TechnologyConceptsPageState();
}

class _TechnologyConceptsPageState extends State<TechnologyConceptsPage> {
  List<(String, String, String)>? _concepts;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final concepts = await widget.api.technologyConcepts(widget.technologyId);
      if (mounted) setState(() => _concepts = concepts);
    } catch (error) {
      if (mounted) setState(() => _error = prepErrorMessage(error));
    }
  }

  @override
  Widget build(BuildContext context) {
    final tone = LearnTone.of(context);
    final concepts = _concepts;
    return Scaffold(
      appBar: AppBar(title: Text(widget.name)),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 40),
          children: [
            if (_error != null)
              Text(_error!, style: TextStyle(color: tone.fail, height: 1.5))
            else if (concepts == null)
              const Padding(padding: EdgeInsets.only(top: 40), child: Center(child: CircularProgressIndicator()))
            else if (concepts.isEmpty)
              Text(
                '${widget.name} is in your technologies now. Learn writes its concepts with your laptop\'s Claude; pull down to check again later.',
                style: TextStyle(fontSize: 14, color: tone.muted, height: 1.5),
              )
            else ...[
              Text('${concepts.length} concepts, in learning order.', style: TextStyle(fontSize: 13, color: tone.muted)),
              const SizedBox(height: 10),
              for (final (i, (id, name, description)) in concepts.indexed)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Material(
                    color: tone.card,
                    shape: RoundedRectangleBorder(side: BorderSide(color: tone.line), borderRadius: BorderRadius.circular(12)),
                    clipBehavior: Clip.antiAlias,
                    child: ListTile(
                    leading: Text('${i + 1}', style: TextStyle(color: tone.muted, fontWeight: FontWeight.w700)),
                    title: Text(name, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: tone.strong)),
                    subtitle: description.isEmpty ? null : Text(description, maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12.5, color: tone.muted)),
                    onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => ConceptPage(api: widget.api, conceptId: id, title: name))),
                  ),
                  ),
                ),
            ],
          ],
        ),
      ),
    );
  }
}
