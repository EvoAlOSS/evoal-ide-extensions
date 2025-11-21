grammar DataDescriptionLanguage
import 'evoal-base-language'
import 'model-types'

entry DataDescriptionModelRule returns DataDescriptionModule:
    (imports+=ImportRule )* 'module' name=QualifiedName  '{' ('types' ':' (types+=DataTypeDefinitionRule )* )? ('data' ':' (descriptions+=DataDescriptionRule )* )? ('constraints' ':' (constraints+=StatementRule )* )? '}'  
;

ScaleType returns ScaleType:
    ScaleType_Nominal | ScaleType_Ordinal | ScaleType_Cardinal | ScaleType_Quotient
;
ScaleType_Nominal returns ScaleType_Nominal: 'nominal' ;
ScaleType_Ordinal returns ScaleType_Ordinal: 'ordinal' ;
ScaleType_Cardinal returns ScaleType_Cardinal: 'cardinal' ;
ScaleType_Quotient returns ScaleType_Quotient: 'quotient' ;

RepresentationType returns RepresentationType:
    RepresentationType_Real | RepresentationType_Integer | RepresentationType_Boolean | RepresentationType_String
;
RepresentationType_Real returns RepresentationType_Real: 'real' ;
RepresentationType_Integer returns RepresentationType_Integer: 'integer' ;
RepresentationType_Boolean returns RepresentationType_Boolean: 'boolean' ;
RepresentationType_String returns RepresentationType_String: 'string' ;

DataTypeDefinitionRule returns DataTypeDefinition:
    (constraints2+=ConstraintRule )* scale=ScaleType  'type' name=StringOrId  ('description' ':' description=STRING  )? ('with' 'constraints' ':' (constraints+=StatementRule )* )? ';'  
;

DataDescriptionRule returns DataDescription:
    TypedBaseDataDescriptionRule | UntypedBaseDataDescriptionRule | StructuredDataDescriptionRule 
;

TypedBaseDataDescriptionRule returns TypedBaseDataDescription:
    (constraints2+=ConstraintRule )* representation=RepresentationType  'data' name=StringOrId  'of' 'type' ^type=[DataTypeDefinition:QualifiedName ] ('with' 'constraints' ':' (constraints+=StatementRule )* )? ';'  
;

UntypedBaseDataDescriptionRule returns UntypedBaseDataDescription:
    (constraints2+=ConstraintRule )* (scale=ScaleType )? representation=RepresentationType  'data' name=StringOrId  ('with' 'constraints' ':' (constraints+=StatementRule )* )? ';'  
;

StructuredDataDescriptionRule returns StructuredDataDescription:
    'data' name=StringOrId  'of' 'instance' ^type=[TypeDefinition:QualifiedName ] ';'  
;

StatementRule returns Expression:
    ExpressionRule ';'  
;